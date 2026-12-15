#!/usr/bin/env node
/**
 * ADOP-WO-0002 B04 — contract boundaries over the real source tree.
 *
 * The build/parity contract only holds if the shared layers keep their dependencies
 * straight. This check fails the build when:
 *
 *   1. the engine (`src/engine/**`) imports a browser-only or UI module — DOM
 *      helpers, the platform port, React, components, the UI resource set;
 *   2. a tool engine (`src/tools/<tool>/*.ts`, i.e. everything but the pane `.tsx`)
 *      does the same;
 *   3. a machine contract starts carrying UI copy: an engine module importing
 *      `src/i18n`;
 *   4. a component imports the engine's internal path instead of the tool registry.
 *
 * Exit code 0 = PASS, 1 = FAIL. Every line is `PASS <rule>` or `FAIL <rule> …`.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const SRC = join(ROOT, 'src');

const BROWSER_ONLY = ['lib/dom', 'lib/fileBus', 'lib/idb', 'lib/useMediaQuery', 'platform/', 'react', 'react-dom', 'components/', 'styles/'];
const UI_RESOURCES = ['i18n'];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function importsOf(file) {
  const text = readFileSync(file, 'utf8');
  const specifiers = [];
  for (const match of text.matchAll(/^\s*import\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
    specifiers.push(match[1]);
  }
  for (const match of text.matchAll(/^\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/gm)) {
    specifiers.push(match[1]);
  }
  return specifiers;
}

function offends(file, list) {
  return importsOf(file).filter((specifier) => list.some((entry) => specifier.includes(entry)));
}

const results = [];
function record(rule, failures) {
  results.push({ rule, failures });
}

// 1. engine stays platform-independent
{
  const failures = [];
  for (const file of walk(join(SRC, 'engine')).filter((f) => f.endsWith('.ts'))) {
    for (const specifier of offends(file, [...BROWSER_ONLY, ...UI_RESOURCES])) {
      failures.push(`${relative(ROOT, file)} → ${specifier}`);
    }
  }
  record('engine imports no DOM, platform, React or UI resource module', failures);
}

// 2. tool engines (non-pane sources) stay platform-independent
{
  const failures = [];
  const toolsDir = join(SRC, 'tools');
  for (const file of walk(toolsDir).filter((f) => f.endsWith('.ts'))) {
    for (const specifier of offends(file, BROWSER_ONLY)) {
      failures.push(`${relative(ROOT, file)} → ${specifier}`);
    }
  }
  record('tool engines import no DOM or platform module (P2)', failures);
}

// 3. an engine that must not read UI copy is the one that produces machine payloads
{
  const forbidden = ['engine/core', 'engine/parser', 'engine/project', 'engine/artifacts'];
  const failures = [];
  for (const file of walk(join(SRC, 'engine')).filter((f) => f.endsWith('.ts'))) {
    const rel = relative(SRC, file).replace(/\\/g, '/');
    if (!forbidden.some((prefix) => rel.startsWith(prefix))) continue;
    for (const specifier of offends(file, UI_RESOURCES)) failures.push(`${rel} → ${specifier}`);
  }
  record('machine-contract modules do not import UI resources', failures);
}

// 4. components reach the engine through the registry/adapters, not internal files
{
  const failures = [];
  for (const file of walk(join(SRC, 'components')).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))) {
    for (const specifier of importsOf(file)) {
      if (/tools\/[a-z]+\/(adapter|emit|ir|read|write|bundle|xml|store|sample)/.test(specifier)) {
        failures.push(`${relative(ROOT, file)} → ${specifier}`);
      }
    }
  }
  record('components use the registry instead of tool internals', failures);
}

let failed = 0;
for (const { rule, failures } of results) {
  if (failures.length === 0) {
    console.log(`PASS ${rule}`);
  } else {
    failed += 1;
    console.log(`FAIL ${rule}`);
    for (const line of failures.slice(0, 20)) console.log(`     ${line}`);
    if (failures.length > 20) console.log(`     … ${failures.length - 20} more`);
  }
}
console.log(`\ncontracts: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
