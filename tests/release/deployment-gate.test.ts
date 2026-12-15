/**
 * WO-OPS-01C/E — the deployment gate is a contract. These tests read the
 * workflow itself: actions, approval input, SHA pinning, the shared lock, deploy
 * permissions and the preservation/verification steps must not silently vanish.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const live = readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8');
const reference = readFileSync(path.join(ROOT, 'docs/ci-workflow.yml'), 'utf8');
const site = readFileSync(path.join(ROOT, 'tools/release/site.mjs'), 'utf8');

/** Every `run:` body (block or inline), so we can prove no dispatch input reaches a shell. */
function runBlocks(text: string): string[] {
  const lines = text.split('\n');
  const blocks: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const opener = lines[index].match(/^(\s*)run: \|\s*$/);
    if (opener) {
      const indent = opener[1].length + 2;
      const body: string[] = [];
      for (let next = index + 1; next < lines.length; next += 1) {
        const line = lines[next];
        if (line.trim() && (line.match(/^\s*/)?.[0].length ?? 0) < indent) break;
        body.push(line);
      }
      blocks.push(body.join('\n'));
      continue;
    }
    const inline = lines[index].match(/^(\s*)run:\s*(\S.*)$/);
    if (inline) blocks.push(inline[2]);
  }
  return blocks;
}

describe('on-demand deployment workflow (WO-OPS-01C)', () => {
  it('offers the production lifecycle actions and only publishes on dispatch', () => {
    // ADOP-WO-0002 A04 retired the beta channel: only production actions remain.
    for (const action of ['production-deploy', 'production-rollback']) {
      expect(live).toContain(`- ${action}`);
    }
    expect(live).toContain('approval_reference:');
    expect(live).toContain('source_sha:');
    expect(live).toContain('source_ref:');
    expect(live).not.toMatch(/push:\s*\n\s*branches: \[main\]\s*\n\s*pages:/);
    const deploy = live.slice(live.indexOf('\n  deploy:'));
    expect(deploy).toContain("github.event_name == 'workflow_dispatch'");
    expect(deploy).not.toContain("github.event_name == 'push'");
  });

  it('pins the exact source SHA and requires an approval reference', () => {
    expect(live).toContain('Pin and verify the deployment SHA');
    expect(live).toContain('test "${#SOURCE_SHA}" -eq 40');
    expect(live).toContain('test "$(git rev-parse HEAD)" = "$SOURCE_SHA"');
    expect(live).toContain('approval_reference is required for deployments');
    expect(live).toContain('production deployment must be dispatched from main');
  });

  it('requires prior CI evidence or runs the full gate', () => {
    expect(live).toContain('Prior CI evidence for the SHA');
    expect(live).toContain('--workflow deploy.yml --commit');
    expect(live).toContain("steps.evidence.outputs.found != 'true'");
    expect(live).toContain('npm test');
    expect(live).toContain('npx tsc --noEmit');
  });

  it('serialises every deployment on one lock and scopes Pages write to deploy', () => {
    expect(live).toContain("'pages-site'");
    expect(live).toContain('cancel-in-progress: false');
    const build = live.slice(live.indexOf('\n  build:'), live.indexOf('\n  deploy:'));
    expect(build).not.toContain('pages: write');
    expect(build).not.toContain('id-token: write');
    const deploy = live.slice(live.indexOf('\n  deploy:'));
    expect(deploy).toContain('pages: write');
    expect(deploy).toContain('id-token: write');
    expect(live).not.toContain('continue-on-error');
    expect(live).not.toMatch(/\|\|\s*true/);
  });

  it('preserves and verifies what it does not own before and after publishing', () => {
    expect(live).toContain('capture --base');
    expect(live).toContain('--action "$ACTION"');
    expect(live).toContain('site.mjs verify');
    expect(site).toContain('Baseline integrity failed');
    expect(site).toContain('would change');
    expect(site).toContain('artifactSha256');
    expect(site).toContain('approvalReference');
    expect(live).toContain('Upload deployment manifest');
  });

  it('keeps the documented gate copy in step with the live workflow', () => {
    for (const marker of ['production-deploy', 'pages-site', 'approval_reference', 'site.mjs verify']) {
      expect(reference, marker).toContain(marker);
    }
    expect(reference).toBe(live);
  });
});

describe('WO-OPS-01 final corrections', () => {
  it('locks deployments to the committed production artifact list and SHA', () => {
    const baseline = JSON.parse(readFileSync(path.join(ROOT, 'tools/release/production-baseline.json'), 'utf8')) as {
      kind: string;
      sourceSha: string;
      files: Record<string, string>;
      artifactSha256: string;
    };
    expect(baseline.kind).toBe('adop0001.production-baseline.v1');
    // Refreshed by the ADOP-WO-0002 A06 production deployment (run 49529353525).
    expect(baseline.sourceSha).toBe('d89f9f29d5209444bd1675ea6031de11af958328');
    expect(Object.keys(baseline.files)).toHaveLength(11);
    expect(baseline.artifactSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(live).toContain('baseline_sha:');
    expect(live).toContain('tools/release/production-baseline.json');
    expect(live).toContain('--expect-sha "$BASELINE_SHA"');
    expect(site).toContain('Production baseline mismatch');
    expect(site).toContain('Production baseline SHA mismatch');
    expect(site).toContain('Production baseline artifact hash does not match its file list');
  });

  it('binds CI evidence to the checkout SHA and excludes publishing runs', () => {
    expect(live).toContain('ACTUAL_SHA=$(git rev-parse HEAD)');
    expect(live).toContain('test "$ACTUAL_SHA" = "$SOURCE_SHA"');
    expect(live).toContain('--json headSha,conclusion,jobs');
    expect(live).toContain('select(.name == "deploy" and .conclusion == "success")');
    expect(live).toContain('[ "$RUN_SHA" = "$ACTUAL_SHA" ]');
  });

  it('restricts production to main and rollback to approved prior evidence', () => {
    expect(live).toContain('source_ref must be refs/heads/main for production actions');
    expect(live).toContain('git merge-base --is-ancestor "$SOURCE_SHA" refs/remotes/origin/main');
    expect(live).toContain('rollback requires artifact_run_id');
    expect(live).toContain('artifact_run_id is only valid for rollbacks');
    expect(live).toContain('rollback-check');
    expect(live).toContain('--prior-approval');
    expect(site).toContain('Rollback requires a prior approved deployment manifest');
    expect(site).toContain('no approved deployment record for this SHA');
    expect(site).toContain('Rollback artifact does not match the approved deployment');
  });

  it('never interpolates dispatch inputs into shell text', () => {
    const blocks = runBlocks(live);
    expect(blocks.length).toBeGreaterThan(10);
    for (const block of blocks) {
      expect(block).not.toMatch(/\$\{\{\s*inputs\./);
      expect(block).not.toMatch(/\$\{\{\s*github\.event\./);
    }
  });
});