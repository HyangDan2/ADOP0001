/**
 * ADOP-WO-0002 A04 — single-channel GitHub Pages assembly.
 *
 * The beta channel was retired: the product is built once and published once at
 * /ADOP0001/. GitHub Pages replaces the whole site on every deployment, so the
 * assembler still captures the live bytes, overlays the production build and
 * refuses the deployment when anything it does not own would change. The retired
 * beta overlay (`beta/`) is part of that preserved set: it is carried forward
 * byte for byte and never written again, so retiring the channel never deletes a
 * deployed artifact or the browser storage a beta visitor already holds.
 *
 * Only Node built-ins are used. Network access is limited to the configured
 * Pages origin.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SITE_MANIFEST = 'site-manifest.json';
export const MANIFEST_VERSION = 'adop0001.site-manifest.v2';
/** The one manifest format this release still reads: the retired two-channel one. */
export const LEGACY_MANIFEST_VERSION = 'adop0001.site-manifest.v1';
export const BASELINE_VERSION = 'adop0001.production-baseline.v1';
const META_DIR = '_release/';
/** Published build actions. A retired channel action is refused by name. */
export const DEPLOY_ACTIONS = ['production-deploy', 'production-rollback'];
export const RETIRED_ACTIONS = ['beta-deploy', 'beta-rollback', 'beta-remove'];
/**
 * Path of the retired beta channel (WO-OPS-01A/B, retired by ADOP-WO-0002 A04).
 * Files here are published history: preserved and verified, never rewritten.
 */
const RETIRED_PREFIXES = ['beta/'];

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function safeRelative(input) {
  const normal = input.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normal || normal.split('/').some((part) => part === '..' || part === '')) {
    throw new Error(`Unsafe site path: ${input}`);
  }
  if (/[\u0000-\u001f\u007f]/.test(normal)) throw new Error(`Unsafe site path: ${input}`);
  return normal;
}

export async function listFiles(root) {
  const out = [];
  async function walk(current, prefix) {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const relative = safeRelative(prefix ? `${prefix}/${entry.name}` : entry.name);
      if (entry.isDirectory()) await walk(path.join(current, entry.name), relative);
      else if (entry.isFile()) out.push(relative);
    }
  }
  await walk(root, '');
  return out.sort();
}

export function isMetadata(file) {
  return file === SITE_MANIFEST || file.startsWith(META_DIR);
}

/** True for a path that belongs to the retired beta channel. */
export function isRetired(file) {
  return RETIRED_PREFIXES.some(
    (prefix) => file === prefix.replace(/\/$/, '') || file.startsWith(prefix),
  );
}

/**
 * Split a site tree into the published build and the retired channel it still
 * serves. Site metadata belongs to neither.
 */
export async function snapshot(root) {
  const files = (await listFiles(root)).filter((file) => !isMetadata(file));
  const retired = files.filter(isRetired);
  return {
    published: await hashFiles(root, files.filter((file) => !isRetired(file))),
    retired: await hashFiles(root, retired),
  };
}

export async function hashFiles(root, files) {
  const map = {};
  for (const file of [...files].sort()) {
    map[file] = sha256(await readFile(path.join(root, file)));
  }
  return map;
}

export function diffHashes(expected, actual) {
  const problems = [];
  for (const [file, hash] of Object.entries(expected)) {
    if (!(file in actual)) problems.push(`missing ${file}`);
    else if (actual[file] !== hash) problems.push(`changed ${file}`);
  }
  for (const file of Object.keys(actual)) {
    if (!(file in expected)) problems.push(`added ${file}`);
  }
  return problems;
}

function channelRecord(state, sourceSha, files, extra = {}) {
  return {
    state,
    sourceSha: sourceSha ?? null,
    files,
    artifactSha256: sha256(canonicalJson({ files })),
    ...extra,
  };
}

export function emptyManifest(now) {
  return {
    kind: MANIFEST_VERSION,
    updatedAt: now,
    channel: channelRecord('NONE', null, {}),
    retired: { channel: 'beta', state: 'RETIRED', sourceSha: null, files: {} },
    deployments: [],
  };
}

/**
 * Read a site manifest of either format. A manifest written before the beta
 * retirement is upgraded in memory: its production record becomes the published
 * channel and its beta record becomes the preserved retired set, so a capture
 * carries every deployed beta byte forward instead of dropping it.
 */
export function normalizeManifest(parsed, now = new Date().toISOString()) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.kind === MANIFEST_VERSION) {
    return {
      ...parsed,
      channel: parsed.channel ?? channelRecord('NONE', null, {}),
      retired: {
        channel: 'beta',
        state: 'RETIRED',
        ...(parsed.retired ?? {}),
        files: { ...(parsed.retired?.files ?? {}) },
      },
      deployments: parsed.deployments ?? [],
    };
  }
  if (parsed.kind === LEGACY_MANIFEST_VERSION) {
    const production = parsed.channels?.production;
    const beta = parsed.channels?.beta;
    const betaDeployed = beta?.state === 'DEPLOYED' && beta?.files && Object.keys(beta.files).length > 0;
    return {
      kind: MANIFEST_VERSION,
      updatedAt: parsed.updatedAt ?? now,
      channel: production ?? channelRecord('NONE', null, {}),
      retired: {
        channel: 'beta',
        state: 'RETIRED',
        sourceSha: beta?.sourceSha ?? null,
        recordedAt: parsed.updatedAt ?? now,
        files: betaDeployed ? { ...beta.files } : {},
      },
      deployments: parsed.deployments ?? [],
    };
  }
  throw new Error(`Site manifest has an unknown format: ${parsed.kind}`);
}

/**
 * The committed production baseline: the full artifact list and hashes of the
 * approved live deployment, bound to the SHA that produced them. Every deploy
 * compares the captured live site against this list before assembling anything.
 */
export function productionBaseline(productionFiles, sourceSha, now) {
  const files = { ...productionFiles };
  return {
    kind: BASELINE_VERSION,
    sourceSha,
    capturedAt: now,
    files,
    artifactSha256: sha256(canonicalJson({ files })),
  };
}

export async function readProductionBaseline(file) {
  let parsed;
  try {
    parsed = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new Error(`Production baseline unreadable: ${file}`);
  }
  return parsed;
}

export function verifyProductionBaseline(baseline, liveProduction, expectedSha = '') {
  if (!baseline || baseline.kind !== BASELINE_VERSION) {
    throw new Error('Production baseline is missing or has an unknown format');
  }
  if (!/^[0-9a-f]{40}$/.test(baseline.sourceSha ?? '')) {
    throw new Error('Production baseline has no valid source SHA');
  }
  if (!baseline.files || typeof baseline.files !== 'object' || Object.keys(baseline.files).length === 0) {
    throw new Error('Production baseline has no artifacts');
  }
  if (baseline.artifactSha256 !== sha256(canonicalJson({ files: baseline.files }))) {
    throw new Error('Production baseline artifact hash does not match its file list');
  }
  if (expectedSha && baseline.sourceSha !== expectedSha) {
    throw new Error(`Production baseline SHA mismatch: expected ${expectedSha}, baseline ${baseline.sourceSha}`);
  }
  const problems = diffHashes(baseline.files, liveProduction);
  if (problems.length) {
    throw new Error(`Production baseline mismatch (${problems.length}): ${problems.slice(0, 5).join(', ')}`);
  }
}

/**
 * A rollback may only replay an approved, frozen deployment: the prior manifest
 * must record that SHA and approval, and the frozen dist must reproduce the
 * recorded artifact hashes byte for byte.
 */
export function verifyRollback({ manifest, channel = 'production', sourceSha, distPublished }) {
  if (!manifest || manifest.kind !== MANIFEST_VERSION) {
    throw new Error('Rollback manifest is missing or invalid');
  }
  if (channel !== 'production') {
    throw new Error(`Rollback refused: the ${channel} channel was retired; only production can be rolled back`);
  }
  const record = manifest.channel;
  if (!record || record.state !== 'DEPLOYED') {
    throw new Error(`Rollback refused: ${channel} has no deployed baseline`);
  }
  if (record.sourceSha !== sourceSha) {
    throw new Error(`Rollback SHA ${sourceSha} does not match recorded ${record.sourceSha}`);
  }
  if (record.artifactSha256 !== sha256(canonicalJson({ files: record.files }))) {
    throw new Error('Rollback manifest artifact hash is invalid');
  }
  const approved = (manifest.deployments ?? [])
    .filter((item) => item.sourceSha === sourceSha && item.approvalReference)
    .at(-1);
  if (!approved) throw new Error('Rollback refused: no approved deployment record for this SHA');
  const problems = diffHashes(record.files, distPublished);
  if (problems.length) {
    throw new Error(`Rollback artifact does not match the approved deployment (${problems.slice(0, 5).join(', ')})`);
  }
  return { approvalReference: approved.approvalReference, record };
}

export async function readManifest(root) {
  try {
    return JSON.parse(await readFile(path.join(root, SITE_MANIFEST), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * The live site must still match what the manifest recorded: the published files
 * exactly, and the retired channel's bytes exactly.
 */
export async function verifyBaseline(root, manifest) {
  if (!manifest) return;
  const live = await snapshot(root);
  const record = manifest.channel;
  if (record?.state === 'DEPLOYED') {
    const problems = diffHashes(record.files, live.published);
    if (problems.length) {
      throw new Error(`Baseline integrity failed for production: ${problems.slice(0, 5).join(', ')}`);
    }
  }
  const expectedRetired = manifest.retired?.files ?? {};
  if (Object.keys(expectedRetired).length) {
    const retiredProblems = diffHashes(expectedRetired, live.retired);
    if (retiredProblems.length) {
      throw new Error(`Baseline integrity failed for the retired beta channel: ${retiredProblems.slice(0, 5).join(', ')}`);
    }
  }
}

export async function copyTree(from, to, transform = (file) => file, filter = () => true) {
  const files = (await listFiles(from)).filter(filter);
  for (const file of files) {
    const destination = safeRelative(transform(file));
    const target = path.join(to, destination);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, await readFile(path.join(from, file)));
  }
}

/**
 * Overlay the production build on a captured live site.
 *
 * @returns {Promise<{manifest: object, channel: string, files: Record<string,string>}>}
 */
export async function assembleSite({
  action,
  liveDir,
  distDir,
  outDir,
  sourceSha,
  approvalReference,
  ciRunId,
  priorApproval = '',
  priorRun = '',
  now = new Date().toISOString(),
}) {
  if (RETIRED_ACTIONS.includes(action)) {
    throw new Error(`Unknown deployment action: ${action} (the beta channel was retired; only production is published)`);
  }
  if (!DEPLOY_ACTIONS.includes(action)) throw new Error(`Unknown deployment action: ${action}`);
  if (action.endsWith('-rollback') && !priorApproval) {
    throw new Error('Rollback requires a prior approved deployment manifest');
  }

  const distFiles = await listFiles(distDir);
  const retiredInDist = distFiles.filter(isRetired);
  if (retiredInDist.length) {
    throw new Error(`The production build must not contain retired channel paths: ${retiredInDist.slice(0, 5).join(', ')}`);
  }

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const current = (await stat(liveDir)).isDirectory()
    ? await snapshot(liveDir)
    : { published: {}, retired: {} };
  const previousRaw = await readManifest(liveDir);
  const previous = previousRaw ? normalizeManifest(previousRaw, now) : emptyManifest(now);
  await verifyBaseline(liveDir, previous);

  if (Object.keys(current.published).length === 0) {
    throw new Error('Production baseline is empty; refusing to replace an unknown site');
  }

  // Carry forward what this release does not own — site metadata, the retired
  // overlay and any root file the recorded deployment never claimed (an owner
  // added CNAME, say) — then publish the build. Stale build files that the
  // previous deployment recorded are replaced, not accumulated.
  const recorded = previous.channel?.state === 'DEPLOYED' ? previous.channel.files : {};
  await copyTree(
    liveDir,
    outDir,
    (file) => file,
    (file) => isMetadata(file) || isRetired(file) || !(file in recorded),
  );
  await copyTree(distDir, outDir);

  const next = await snapshot(outDir);
  const problems = diffHashes(current.retired, next.retired);
  if (problems.length) {
    throw new Error(`Refusing ${action}: the retired beta channel would change (${problems.slice(0, 5).join(', ')})`);
  }

  const manifest = {
    kind: MANIFEST_VERSION,
    updatedAt: now,
    channel: channelRecord('DEPLOYED', sourceSha, next.published, { deployedAt: now }),
    retired: {
      channel: 'beta',
      state: 'RETIRED',
      sourceSha: previous.retired?.sourceSha ?? null,
      recordedAt: previous.retired?.recordedAt ?? previous.updatedAt ?? now,
      files: next.retired,
    },
    deployments: [
      ...(previous.deployments ?? []),
      {
        action,
        channel: 'production',
        sourceSha,
        approvalReference,
        ciRunId,
        priorApproval: priorApproval || null,
        priorRun: priorRun || null,
        deployedAt: now,
      },
    ].slice(-20),
  };

  await mkdir(path.join(outDir, META_DIR, 'manifests'), { recursive: true });
  const history = `${META_DIR}manifests/production-${sourceSha}.json`;
  await writeFile(path.join(outDir, SITE_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(path.join(outDir, history), `${JSON.stringify(manifest.channel, null, 2)}\n`);
  return { manifest, channel: 'production', files: manifest.channel.files };
}
function decodeEntities(value) {
  return value.replace(/&amp;/g, '&').replace(/&quot;/g, '"');
}

export function discoverPaths(text, fromUrl, baseUrl, kind) {
  const refs = new Set();
  const push = (ref) => {
    const clean = decodeEntities(ref).trim();
    if (!clean || clean.startsWith('#') || /^(mailto:|tel:|data:|javascript:)/i.test(clean)) return;
    let url;
    try {
      url = new URL(clean, fromUrl);
    } catch {
      return;
    }
    if (url.origin !== new URL(baseUrl).origin || !url.pathname.startsWith(new URL(baseUrl).pathname)) return;
    refs.add(url.pathname);
  };
  if (kind === 'html') {
    for (const match of text.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)) push(match[1]);
    // Only URL-bearing meta tags; `content` on any meta also carries CSP text.
    for (const tag of text.matchAll(/<meta\b[^>]*>/gi)) {
      const key = tag[0].match(/(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (key !== 'og:image' && key !== 'twitter:image') continue;
      const content = tag[0].match(/content\s*=\s*["']([^"']+)["']/i)?.[1];
      if (content) push(content);
    }
  } else if (kind === 'css') {
    for (const match of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) push(match[1]);
  } else if (kind === 'json') {
    for (const match of text.matchAll(/"(?:src|start_url)"\s*:\s*"([^"]+)"/g)) push(match[1]);
  }
  return [...refs];
}

function relativeSitePath(pathname, baseUrl) {
  const basePath = new URL(baseUrl).pathname.replace(/\/?$/, '/');
  const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname.replace(/^\//, '');
  return safeRelative(relative || 'index.html');
}

async function getText(url) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok) return null;
  return { text: await response.text(), type: response.headers.get('content-type') ?? '' };
}

/**
 * Capture the live site into a local directory plus a manifest.
 * A live manifest fixes the file set (published plus the retired channel). The
 * first capture (no site-manifest.json yet) discovers files from the HTML, CSS,
 * web manifest and the known dynamic imports.
 */
export async function captureSite({
  baseUrl,
  outDir,
  extraPaths = ['vendor/mermaid.min.js'],
  baseline = null,
  expectSha = '',
}) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const write = async (relative, body) => {
    const target = path.join(outDir, safeRelative(relative));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  };

  const liveManifest = await getText(new URL(SITE_MANIFEST, base).href);
  let manifest;
  if (liveManifest) {
    const parsed = JSON.parse(liveManifest.text);
    manifest = normalizeManifest(parsed);
    const expected = { ...manifest.channel?.files, ...manifest.retired?.files };
    for (const [relative, hash] of Object.entries(expected)) {
      const response = await fetch(new URL(relative, base), { redirect: 'follow' });
      if (!response.ok) throw new Error(`Live file missing: ${relative} (${response.status})`);
      const body = Buffer.from(await response.arrayBuffer());
      if (sha256(body) !== hash) throw new Error(`Live file hash mismatch: ${relative}`);
      await write(relative, body);
    }
    await verifyBaseline(outDir, manifest);
  } else {
    const queue = ['index.html', ...extraPaths];
    const seen = new Set();
    while (queue.length) {
      const relative = safeRelative(queue.shift());
      if (seen.has(relative)) continue;
      seen.add(relative);
      const response = await fetch(new URL(relative, base), { redirect: 'follow' });
      if (!response.ok) throw new Error(`Live file missing: ${relative} (${response.status})`);
      const body = Buffer.from(await response.arrayBuffer());
      await write(relative, body);
      const extension = path.extname(relative).toLowerCase();
      const kind = extension === '.html' ? 'html' : extension === '.css' ? 'css' : extension === '.json' ? 'json' : null;
      if (!kind) continue;
      const text = body.toString('utf8');
      for (const pathname of discoverPaths(text, new URL(relative, base).href, base, kind)) {
        queue.push(relativeSitePath(pathname, base));
      }
    }

    const files = await snapshot(outDir);
    manifest = emptyManifest(new Date().toISOString());
    manifest.channel = channelRecord('DEPLOYED', baseline?.sourceSha ?? null, files.published, {
      deployedAt: new Date().toISOString(),
      note: 'captured live baseline',
    });
    manifest.retired = { channel: 'beta', state: 'RETIRED', sourceSha: null, files: files.retired };
  }

  if (baseline) {
    const record = manifest.channel;
    if (record?.state === 'DEPLOYED' && record.sourceSha && record.sourceSha !== baseline.sourceSha) {
      throw new Error(`Production baseline SHA mismatch: live deployment ${record.sourceSha}, baseline ${baseline.sourceSha}`);
    }
    verifyProductionBaseline(baseline, (await snapshot(outDir)).published, expectSha);
    if (record?.state === 'DEPLOYED' && !record.sourceSha) record.sourceSha = baseline.sourceSha;
  }
  await write(SITE_MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, files: await listFiles(outDir) };
}

/**
 * Verify a deployed site against an expected manifest (cache-busted fetches).
 * Retried by the caller while the Pages CDN settles.
 */
export async function verifyLive({ baseUrl, expectedManifest }) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const stamp = Date.now();
  const response = await fetch(`${new URL(SITE_MANIFEST, base).href}?v=${stamp}`);
  if (!response.ok) throw new Error(`Deployed manifest missing (${response.status})`);
  const live = normalizeManifest(await response.json());
  const problems = [];
  const expected = expectedManifest.channel;
  const actual = live.channel;
  if (expected.state !== actual?.state) {
    problems.push(`production state ${actual?.state} != ${expected.state}`);
  } else if (expected.state === 'DEPLOYED') {
    if (actual.artifactSha256 !== expected.artifactSha256) problems.push('production artifact hash differs');
    const expectedFiles = Object.keys(expected.files).sort();
    const actualFiles = Object.keys(actual.files ?? {}).sort();
    if (JSON.stringify(expectedFiles) !== JSON.stringify(actualFiles)) problems.push('production file set differs');
    for (const file of expectedFiles) {
      const fileResponse = await fetch(`${new URL(file, base).href}?v=${stamp}`);
      if (!fileResponse.ok) {
        problems.push(`${file} missing (${fileResponse.status})`);
        continue;
      }
      const digest = sha256(Buffer.from(await fileResponse.arrayBuffer()));
      if (digest !== expected.files[file]) problems.push(`${file} bytes differ`);
    }
  }

  const expectedRetired = expectedManifest.retired?.files ?? {};
  const actualRetired = live.retired?.files ?? {};
  for (const [file, hash] of Object.entries(expectedRetired)) {
    if (actualRetired[file] !== hash) {
      problems.push(`${file} retired channel record differs`);
      continue;
    }
    const fileResponse = await fetch(`${new URL(file, base).href}?v=${stamp}`);
    if (!fileResponse.ok) {
      problems.push(`${file} missing (${fileResponse.status})`);
      continue;
    }
    const digest = sha256(Buffer.from(await fileResponse.arrayBuffer()));
    if (digest !== hash) problems.push(`${file} bytes differ`);
  }

  if (live.deployments?.at(-1)?.approvalReference !== expectedManifest.deployments?.at(-1)?.approvalReference) {
    problems.push('approval reference differs');
  }
  if (problems.length) throw new Error(`Live verification failed: ${problems.slice(0, 8).join('; ')}`);
  return live;
}

async function fetchWithRetry(fn, attempts, delayMs) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw last;
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (!argv[index].startsWith('--')) continue;
    const key = argv[index].slice(2);
    const next = argv[index + 1];
    // An explicitly empty value (`--prior-approval ""`) must stay empty, not "true".
    if (typeof next === 'string' && !next.startsWith('--')) {
      args[key] = argv[(index += 1)];
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const args = parseArgs(rest);
  if (command === 'capture') {
    const baseline = args.baseline ? await readProductionBaseline(args.baseline) : null;
    const result = await captureSite({
      baseUrl: args.base,
      outDir: args.out,
      baseline,
      expectSha: args['expect-sha'] ?? '',
    });
    console.log(`captured ${result.files.length} files from ${args.base}`);
  } else if (command === 'baseline') {
    const snap = await snapshot(args.site);
    const baseline = productionBaseline(snap.published, args.sha, new Date().toISOString());
    await writeFile(args.out, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`baseline ${Object.keys(baseline.files).length} files at ${args.sha} (${baseline.artifactSha256})`);
  } else if (command === 'rollback-check') {
    const manifest = normalizeManifest(JSON.parse(await readFile(args.manifest, 'utf8')));
    const snap = await snapshot(args.dist);
    const { approvalReference } = verifyRollback({
      manifest,
      channel: args.channel ?? 'production',
      sourceSha: args.sha,
      distPublished: snap.published,
    });
    if (args.print === 'approval') console.log(approvalReference);
    else console.log(`rollback evidence verified for ${args.channel ?? 'production'} at ${args.sha} (${approvalReference})`);
  } else if (command === 'assemble') {
    const result = await assembleSite({
      action: args.action,
      liveDir: args.live,
      distDir: args.dist,
      outDir: args.out,
      sourceSha: args.sha,
      approvalReference: args.approval,
      ciRunId: args.ci,
      priorApproval: args['prior-approval'] ?? '',
      priorRun: args['prior-run'] ?? '',
      now: args.now,
    });
    console.log(`${args.action}: ${result.channel} ${Object.keys(result.files).length} files, artifact ${result.manifest.channel.artifactSha256}`);
  } else if (command === 'verify') {
    const expected = normalizeManifest(JSON.parse(await readFile(args.manifest, 'utf8')));
    await fetchWithRetry(() => verifyLive({ baseUrl: args.base, expectedManifest: expected }), Number(args.attempts ?? 12), Number(args.delay ?? 5000));
    console.log(`verified ${args.base} against ${args.manifest}`);
  } else {
    throw new Error(`Usage: site.mjs capture|baseline|rollback-check|assemble|verify ...`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
