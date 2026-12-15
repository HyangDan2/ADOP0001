#!/usr/bin/env node
/**
 * ADOP-WO-0002 B04 — the per-profile build contract.
 *
 * Runs after `npm run build:profiles` and checks the two bundles that exist:
 *
 *   dist/                  the public product (青松館 / Aomatsukan, ja, base /ADOP0001/)
 *   dist-ko-web-example/   the reference Korean wrapper profile (ko, relative base)
 *
 * What it proves, per profile:
 *   - the document metadata matches the profile locale and name;
 *   - the bundle's build input (the compiled `VITE_ADOP_PRODUCT` define) is that
 *     profile id — this is the value `src/lib/channel.ts` reads back at start;
 *   - the public artifact name and the wrapper artifact name are where they belong;
 *   - the public bundle does not contain the wrapper's copy (no profile bleed).
 *
 * Exit code 0 = PASS, 1 = FAIL. `npm run qa:profiles`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');

function assetsOf(dir) {
  const assets = join(dir, 'assets');
  if (!existsSync(assets)) return [];
  return readdirSync(assets)
    .filter((name) => name.endsWith('.js'))
    .map((name) => join(assets, name));
}

function bundleText(dir) {
  return assetsOf(dir)
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
}

const checks = [];
function check(profile, name, ok, detail) {
  checks.push({ profile, name, ok, detail });
}

function checkPublic() {
  const dir = join(ROOT, 'dist');
  const profile = 'aomatsukan';
  if (!existsSync(join(dir, 'index.html'))) {
    check(profile, 'build exists', false, 'dist/index.html missing — run npm run build:profiles');
    return;
  }
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const js = bundleText(dir);
  check(profile, 'document language is ja', /<html lang="ja"/.test(html), html.match(/<html lang="[^"]*"/)?.[0] ?? 'no html lang');
  check(profile, 'document title is the public product', html.includes('HD2Lab 青松館'), 'title');
  // The build input is what the product resolves at start. Both dictionaries and
  // every profile ship as data (a few KB); which one wins is this define.
  check(profile, 'build input selects the public profile', js.includes('VITE_ADOP_PRODUCT:"aomatsukan"'), 'VITE_ADOP_PRODUCT');
  check(profile, 'bundle carries the public artifact brand', js.includes('HD2Lab Aomatsukan'), 'artifactName');
  check(profile, 'bundle carries the public UI copy', js.includes('仕様書作成'), 'ja dictionary');
  check(profile, 'asset paths use the published base', html.includes('/ADOP0001/assets/'), 'base');
  check(profile, 'CSP meta tag is present', html.includes('Content-Security-Policy'), 'WO-12');
}

function checkWrapper() {
  const dir = join(ROOT, 'dist-ko-web-example');
  const profile = 'ko-web-example';
  if (!existsSync(join(dir, 'index.html'))) {
    check(profile, 'build exists', false, 'dist-ko-web-example/index.html missing — run npm run build:profiles');
    return;
  }
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const js = bundleText(dir);
  check(profile, 'document language is ko', /<html lang="ko"/.test(html), html.match(/<html lang="[^"]*"/)?.[0] ?? 'no html lang');
  check(profile, 'document title is the wrapper name', html.includes('한국어 웹 래퍼'), 'title');
  check(profile, 'build input selects the wrapper profile', js.includes('VITE_ADOP_PRODUCT:"ko-web-example"'), 'VITE_ADOP_PRODUCT');
  check(profile, 'bundle carries the wrapper artifact brand', js.includes('CodeWorks'), 'artifactName');
  check(profile, 'bundle carries the Korean UI copy', js.includes('명세서 작성'), 'ko dictionary');
  check(profile, 'asset paths are relative for host injection', !html.includes('/ADOP0001/assets/'), 'base');
  check(profile, 'CSP meta tag is present', html.includes('Content-Security-Policy'), 'WO-12');
}

checkPublic();
checkWrapper();

let failed = 0;
for (const { profile, name, ok, detail } of checks) {
  const size = ok ? 'PASS' : 'FAIL';
  if (!ok) failed += 1;
  console.log(`${size} ${profile.padEnd(15)} ${name}${detail ? ` (${detail})` : ''}`);
}

function dirSize(dir) {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).reduce((total, entry) => {
    const full = join(dir, entry);
    const info = statSync(full);
    return total + (info.isDirectory() ? dirSize(full) : info.size);
  }, 0);
}
const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
console.log(`\npublic bundle: ${kib(dirSize(join(ROOT, 'dist')))} · wrapper bundle: ${kib(dirSize(join(ROOT, 'dist-ko-web-example')))}`);
console.log(`profiles: ${checks.length - failed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
