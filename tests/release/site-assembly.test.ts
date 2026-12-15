/**
 * @vitest-environment node
 *
 * ADOP-WO-0002 A04 — the deployment assembler publishes one channel and must
 * never rewrite what it does not own. The retired beta overlay is the important
 * case: it stays byte-identical through every later deployment, so retiring the
 * channel does not delete a deployed artifact. These tests work on real
 * directories and real hashes; the integration cases serve the site over HTTP to
 * exercise capture and post-deploy verification.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  assembleSite,
  captureSite,
  discoverPaths,
  emptyManifest,
  listFiles,
  normalizeManifest,
  productionBaseline,
  readManifest,
  snapshot,
  verifyLive,
  verifyProductionBaseline,
  verifyRollback,
  type SiteManifest,
} from '../../tools/release/site.mjs';

const PRODUCTION_SHA = '04dd2fc0808e199d5baa09b8b290a5dee25dd4a4';
const BETA_SHA = '6430abafde25795ab9307077d3dd8b82ecf2cda5';

const roots: string[] = [];
const servers: Server[] = [];

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'adop-site-'));
  roots.push(root);
  return root;
}

async function writeTree(root: string, files: Record<string, string>): Promise<void> {
  for (const [relative, body] of Object.entries(files)) {
    const target = path.join(root, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  }
}

const RETIRED_FILES: Record<string, string> = {
  'beta/index.html': '<script src="/ADOP0001/beta/assets/beta.js"></script>',
  'beta/assets/beta.js': 'console.log("beta v2");',
  'beta/favicon.svg': '<svg/>',
};

/** The live site as this release finds it: production at root, beta overlay preserved. */
async function liveSite(): Promise<string> {
  const live = await tempRoot();
  await writeTree(live, {
    'index.html': '<link rel="stylesheet" href="./assets/app.css"><script src="./assets/app.js"></script>',
    'assets/app.js': 'console.log("production");',
    'assets/app.css': 'body{background:url("./bg.png")}',
    'assets/bg.png': 'png-bytes',
    'vendor/mermaid.min.js': 'mermaid',
    'favicon.svg': '<svg/>',
    ...RETIRED_FILES,
  });
  const files = await snapshot(live);
  const manifest = emptyManifest('2026-11-01T00:00:00.000Z');
  manifest.channel = {
    state: 'DEPLOYED',
    sourceSha: PRODUCTION_SHA,
    files: files.published,
    artifactSha256: 'baseline',
    deployedAt: '2026-11-01T00:00:00.000Z',
  };
  manifest.retired = {
    channel: 'beta',
    state: 'RETIRED',
    sourceSha: BETA_SHA,
    recordedAt: '2026-12-01T04:08:27.315Z',
    files: files.retired,
  };
  await writeFile(path.join(live, 'site-manifest.json'), JSON.stringify(manifest, null, 2));
  return live;
}

/** The live site before the retirement: the old two-channel manifest format. */
async function legacyLiveSite(): Promise<string> {
  const live = await liveSite();
  const files = await snapshot(live);
  const legacy = {
    kind: 'adop0001.site-manifest.v1',
    updatedAt: '2026-12-01T04:08:27.315Z',
    channels: {
      production: {
        state: 'DEPLOYED',
        sourceSha: PRODUCTION_SHA,
        files: files.published,
        artifactSha256: 'baseline',
        deployedAt: '2026-11-28T12:35:42.886Z',
      },
      beta: {
        state: 'DEPLOYED',
        sourceSha: BETA_SHA,
        files: files.retired,
        artifactSha256: 'beta-baseline',
        deployedAt: '2026-12-01T04:08:27.315Z',
      },
    },
    deployments: [],
  };
  await writeFile(path.join(live, 'site-manifest.json'), JSON.stringify(legacy, null, 2));
  return live;
}

async function productionDist(version = 'v2'): Promise<string> {
  const dist = await tempRoot();
  await writeTree(dist, {
    'index.html': `<script src="/ADOP0001/assets/app-${version}.js"></script>`,
    [`assets/app-${version}.js`]: `console.log("production ${version}");`,
    'favicon.svg': '<svg/>',
    'vendor/mermaid.min.js': 'mermaid',
  });
  return dist;
}

async function serveSite(root: string): Promise<string> {
  const server = createServer(async (request, response) => {
    const relative = (request.url ?? '/').split('?')[0].replace(/^\/ADOP0001\//, '') || 'index.html';
    try {
      const body = await readFile(path.join(root, relative));
      response.writeHead(200);
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end('not found');
    }
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  return `http://127.0.0.1:${address.port}/ADOP0001/`;
}

afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
  await Promise.all(
    servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

describe('site assembly publishes one channel (ADOP-WO-0002 A04)', () => {
  it('deploys production without changing a single retired beta byte', async () => {
    const live = await liveSite();
    const before = (await snapshot(live)).retired;
    const out = await tempRoot();
    const result = await assembleSite({
      action: 'production-deploy',
      liveDir: live,
      distDir: await productionDist(),
      outDir: out,
      sourceSha: '7d62a89',
      approvalReference: 'ADOP-WO-0002-A06',
      ciRunId: 'r2',
      now: '2026-12-15T00:00:00.000Z',
    });

    expect(result.channel).toBe('production');
    expect(result.manifest.channel.state).toBe('DEPLOYED');
    expect(result.manifest.channel.sourceSha).toBe('7d62a89');
    expect(result.manifest.retired.files).toEqual(before);
    expect(result.manifest.retired.sourceSha).toBe(BETA_SHA);
    expect(await readFile(path.join(out, 'beta/assets/beta.js'), 'utf8')).toContain('beta v2');
    expect(await readFile(path.join(out, 'assets/app-v2.js'), 'utf8')).toContain('production v2');
    expect(result.manifest.deployments.at(-1)).toMatchObject({
      action: 'production-deploy',
      channel: 'production',
      sourceSha: '7d62a89',
      approvalReference: 'ADOP-WO-0002-A06',
      ciRunId: 'r2',
    });
  });

  it('refuses every retired channel action', async () => {
    for (const action of ['beta-deploy', 'beta-rollback', 'beta-remove']) {
      await expect(
        assembleSite({
          action,
          liveDir: await liveSite(),
          distDir: await productionDist(),
          outDir: await tempRoot(),
          sourceSha: '7d62a89',
          approvalReference: 'PO-BETA-1',
          ciRunId: 'r1',
        }),
      ).rejects.toThrow(/beta channel was retired/);
    }
  });

  it('refuses a production build that carries retired channel paths', async () => {
    const dist = await productionDist();
    await writeTree(dist, { 'beta/index.html': 'stale' });
    await expect(
      assembleSite({
        action: 'production-deploy',
        liveDir: await liveSite(),
        distDir: dist,
        outDir: await tempRoot(),
        sourceSha: '7d62a89',
        approvalReference: 'ADOP-WO-0002-A06',
        ciRunId: 'r2',
      }),
    ).rejects.toThrow(/must not contain retired channel paths/);
  });

  it('refuses to deploy when the captured baseline no longer matches its manifest', async () => {
    const live = await liveSite();
    await writeFile(path.join(live, 'assets/app.js'), 'tampered');
    await expect(
      assembleSite({
        action: 'production-deploy',
        liveDir: live,
        distDir: await productionDist(),
        outDir: await tempRoot(),
        sourceSha: '7d62a89',
        approvalReference: 'ADOP-WO-0002-A06',
        ciRunId: 'r2',
      }),
    ).rejects.toThrow(/Baseline integrity failed/);
  });

  it('refuses to deploy when the retired channel bytes were altered', async () => {
    const live = await liveSite();
    await writeFile(path.join(live, 'beta/assets/beta.js'), 'rewritten');
    await expect(
      assembleSite({
        action: 'production-deploy',
        liveDir: live,
        distDir: await productionDist(),
        outDir: await tempRoot(),
        sourceSha: '7d62a89',
        approvalReference: 'ADOP-WO-0002-A06',
        ciRunId: 'r2',
      }),
    ).rejects.toThrow(/Baseline integrity failed for the retired beta channel/);
  });

  it('refuses to replace a production site it could not capture', async () => {
    const emptyLive = await tempRoot();
    await expect(
      assembleSite({
        action: 'production-deploy',
        liveDir: emptyLive,
        distDir: await productionDist(),
        outDir: await tempRoot(),
        sourceSha: '7d62a89',
        approvalReference: 'ADOP-WO-0002-A06',
        ciRunId: 'r2',
      }),
    ).rejects.toThrow(/baseline is empty/);
  });

  it('keeps site metadata and the retired overlay out of the published file set', async () => {
    const live = await liveSite();
    const out = await tempRoot();
    const result = await assembleSite({
      action: 'production-deploy',
      liveDir: live,
      distDir: await productionDist(),
      outDir: out,
      sourceSha: '7d62a89',
      approvalReference: 'ADOP-WO-0002-A06',
      ciRunId: 'r2',
    });
    const files = Object.keys(result.files);
    expect(files.some((file) => file === 'site-manifest.json' || file.startsWith('_release/'))).toBe(false);
    expect(files.some((file) => file.startsWith('beta/'))).toBe(false);
    expect(await readManifest(out)).not.toBeNull();
    expect((await listFiles(out)).some((file) => file.startsWith('_release/manifests/'))).toBe(true);
  });
});

describe('legacy manifest migration', () => {
  it('reads the old two-channel manifest as one channel plus a preserved overlay', async () => {
    const live = await legacyLiveSite();
    const raw = await readManifest(live);
    const manifest = normalizeManifest(raw) as SiteManifest;
    expect(manifest.kind).toBe('adop0001.site-manifest.v2');
    expect(manifest.channel.sourceSha).toBe(PRODUCTION_SHA);
    expect(manifest.retired.sourceSha).toBe(BETA_SHA);
    expect(Object.keys(manifest.retired.files).every((file) => file.startsWith('beta/'))).toBe(true);
  });

  it('carries every deployed beta byte forward through a capture and a deploy', async () => {
    const live = await legacyLiveSite();
    const base = await serveSite(live);
    const captured = await tempRoot();
    const capture = await captureSite({ baseUrl: base, outDir: captured });
    expect(Object.keys(capture.manifest.retired.files)).toEqual(Object.keys(RETIRED_FILES).sort());

    const out = await tempRoot();
    const result = await assembleSite({
      action: 'production-deploy',
      liveDir: captured,
      distDir: await productionDist('v3'),
      outDir: out,
      sourceSha: '7d62a89',
      approvalReference: 'ADOP-WO-0002-A06',
      ciRunId: 'r2',
    });
    expect(await readFile(path.join(out, 'beta/assets/beta.js'), 'utf8')).toContain('beta v2');
    expect(result.manifest.retired.files).toEqual(capture.manifest.retired.files);
  });
});

describe('site discovery and live verification', () => {
  it('keeps discovered paths on the configured origin and base path', () => {
    const paths = discoverPaths(
      '<a href="../outside.html">x</a><img src="https://evil.example/x.png"><script src="/ADOP0001/assets/a.js"></script><link href="./b.css"><meta http-equiv="Content-Security-Policy" content="default-src none; img-src * data:"><meta property="og:image" content="/ADOP0001/og.png">',
      'https://hyangdan2.github.io/ADOP0001/index.html',
      'https://hyangdan2.github.io/ADOP0001/',
      'html',
    );
    expect(paths).toEqual(['/ADOP0001/assets/a.js', '/ADOP0001/b.css', '/ADOP0001/og.png']);
  });

  it('captures a served site and verifies the deployed bytes, retired overlay included', async () => {
    const siteRoot = await liveSite();
    const base = await serveSite(siteRoot);

    // The live site already carries a manifest, so capture downloads exactly that file set.
    const captured = await tempRoot();
    const result = await captureSite({ baseUrl: base, outDir: captured });
    expect(result.files).toContain('assets/app.js');
    expect(result.files).toContain('beta/assets/beta.js');
    const manifest = normalizeManifest(await readManifest(captured)) as SiteManifest;
    expect(manifest.channel.files['assets/app.js']).toBeTruthy();
    expect(manifest.retired.files['beta/assets/beta.js']).toBeTruthy();

    await verifyLive({ baseUrl: base, expectedManifest: manifest });
    const broken = structuredClone(manifest) as SiteManifest;
    broken.channel.files['assets/app.js'] = '0'.repeat(64);
    await expect(verifyLive({ baseUrl: base, expectedManifest: broken })).rejects.toThrow(/bytes differ/);

    const alteredRetired = structuredClone(manifest) as SiteManifest;
    alteredRetired.retired.files['beta/assets/beta.js'] = '0'.repeat(64);
    await expect(verifyLive({ baseUrl: base, expectedManifest: alteredRetired })).rejects.toThrow(
      /retired channel record differs/,
    );
  });
});

describe('production baseline and rollback locks (WO-OPS-01 final correction)', () => {
  it('accepts the exact artifact list and refuses missing, extra or changed files', async () => {
    const live = await liveSite();
    const files = (await snapshot(live)).published;
    const baseline = productionBaseline(files, PRODUCTION_SHA, '2026-11-28T00:00:00.000Z');
    expect(() => verifyProductionBaseline(baseline, files, PRODUCTION_SHA)).not.toThrow();

    const missing = { ...files };
    delete missing['assets/app.js'];
    expect(() => verifyProductionBaseline(baseline, missing)).toThrow(/Production baseline mismatch.*missing assets\/app\.js/);

    const extra = { ...files, 'assets/extra.js': '0'.repeat(64) };
    expect(() => verifyProductionBaseline(baseline, extra)).toThrow(/Production baseline mismatch.*added assets\/extra\.js/);

    const tampered = { ...files, 'assets/app.js': '0'.repeat(64) };
    expect(() => verifyProductionBaseline(baseline, tampered)).toThrow(/Production baseline mismatch.*changed assets\/app\.js/);

    expect(() => verifyProductionBaseline(baseline, files, '7d62a89'.padEnd(40, '0'))).toThrow(
      /Production baseline SHA mismatch/,
    );
  });

  it('rejects a baseline whose recorded artifact hash was edited', async () => {
    const live = await liveSite();
    const files = (await snapshot(live)).published;
    const baseline = productionBaseline(files, PRODUCTION_SHA, '2026-11-28T00:00:00.000Z');
    baseline.artifactSha256 = '0'.repeat(64);
    expect(() => verifyProductionBaseline(baseline, files)).toThrow(/artifact hash does not match/);
  });

  it('captures the live site only when it matches the committed baseline and SHA', async () => {
    const siteRoot = await liveSite();
    const base = await serveSite(siteRoot);
    const files = (await snapshot(siteRoot)).published;
    const baseline = productionBaseline(files, PRODUCTION_SHA, '2026-11-28T00:00:00.000Z');

    const captured = await captureSite({ baseUrl: base, outDir: await tempRoot(), baseline, expectSha: PRODUCTION_SHA });
    expect(captured.manifest.channel.sourceSha).toBe(PRODUCTION_SHA);

    await expect(
      captureSite({ baseUrl: base, outDir: await tempRoot(), baseline, expectSha: '7d62a89'.padEnd(40, '0') }),
    ).rejects.toThrow(/Production baseline SHA mismatch/);

    const drifted = productionBaseline(
      { ...files, 'assets/app.js': '0'.repeat(64) },
      PRODUCTION_SHA,
      '2026-11-28T00:00:00.000Z',
    );
    await expect(
      captureSite({ baseUrl: base, outDir: await tempRoot(), baseline: drifted, expectSha: PRODUCTION_SHA }),
    ).rejects.toThrow(/Production baseline mismatch/);
  });

  it('rolls back only to an approved, byte-identical frozen deployment', async () => {
    const live = await liveSite();
    const out = await tempRoot();
    const dist = await productionDist();
    const result = await assembleSite({
      action: 'production-deploy',
      liveDir: live,
      distDir: dist,
      outDir: out,
      sourceSha: PRODUCTION_SHA,
      approvalReference: 'ADOP-WO-0002-A06',
      ciRunId: 'r1',
      now: '2026-12-15T00:00:00.000Z',
    });

    const frozen = (await snapshot(dist)).published;
    expect(() =>
      verifyRollback({ manifest: result.manifest, sourceSha: PRODUCTION_SHA, distPublished: frozen }),
    ).not.toThrow();

    expect(() =>
      verifyRollback({
        manifest: result.manifest,
        sourceSha: '7d62a89'.padEnd(40, '0'),
        distPublished: frozen,
      }),
    ).toThrow(/does not match recorded/);

    const unapproved = structuredClone(result.manifest) as SiteManifest;
    for (const deployment of unapproved.deployments) deployment.approvalReference = null;
    expect(() =>
      verifyRollback({ manifest: unapproved, sourceSha: PRODUCTION_SHA, distPublished: frozen }),
    ).toThrow(/no approved deployment record/);

    expect(() =>
      verifyRollback({
        manifest: result.manifest,
        sourceSha: PRODUCTION_SHA,
        distPublished: { ...frozen, 'assets/app-v2.js': '0'.repeat(64) },
      }),
    ).toThrow(/does not match the approved deployment/);

    expect(() =>
      verifyRollback({
        manifest: result.manifest,
        channel: 'beta' as unknown as 'production',
        sourceSha: PRODUCTION_SHA,
        distPublished: frozen,
      }),
    ).toThrow(/was retired/);

    await expect(
      assembleSite({
        action: 'production-rollback',
        liveDir: out,
        distDir: dist,
        outDir: await tempRoot(),
        sourceSha: PRODUCTION_SHA,
        approvalReference: 'ADOP-WO-0002-A06-RB',
        ciRunId: 'r2',
      }),
    ).rejects.toThrow(/prior approved deployment manifest/);
  });
});
