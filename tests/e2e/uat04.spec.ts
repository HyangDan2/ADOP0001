/**
 * WO-UAT-04 — workspace-level execution, mode selection, simplified AI settings
 * and embedding retrieval, exercised on the real build.
 *
 * QA-01 one mode button, six entries in its modal, no chips and no duplicate in
 *       the kebab menu
 * QA-02 a tool switch keeps the other tool's draft and selection
 * QA-03 the connection panel is LLM(base URL · model · key) + Embedding(the same)
 *       and none of the ten removed controls exists
 * QA-04 a project run expands a subfolder declaration into the file that
 *       implements it and the trace names it, with its reason
 * QA-05 switching projects never mixes contexts (A → B trace, revision)
 * QA-06 a tool's AI preview carries the project context of the file it opened
 * QA-07 embedding retrieval asks before it sends, and falls back locally
 * QA-08 390 px keeps the mode modal and the project panel inside the viewport
 */
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  clickMenuItem,
  openProjectIntelligence,
  openWorkspaceFile,
  setEngineMode,
  switchTool,
} from './shellAccess';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.E2E_DOWNLOADS
  ? path.resolve(process.env.E2E_DOWNLOADS, 'adop0001-uat04')
  : path.resolve(HERE, '../../../downloads/adop0001-uat04');

const UTIL = 'export function double(x: number): number {\n  return x * 2;\n}\n';
const MAIN = "import { double } from '../util';\nexport function run(x: number): number {\n  return double(x);\n}\n";
const README = '# Account service\n\nThe runner doubles an amount.\n';

async function projectZip(files: Record<string, string>, binary: Record<string, string> = {}): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  for (const [name, text] of Object.entries(binary)) zip.file(name, text);
  return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

async function importZip(page: Page, name: string, buffer: Buffer): Promise<void> {
  await openProjectIntelligence(page);
  await expect(page.getByTestId('project-panel')).toBeVisible();
  await page.getByTestId('project-import-zip').setInputFiles({ name, mimeType: 'application/zip', buffer });
  await expect(page.getByTestId('project-summary')).toBeVisible();
}

async function selectProjectFile(page: Page, filePath: string): Promise<void> {
  await page.getByTestId('project-file').filter({ hasText: filePath }).click();
}

async function closePanel(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('project-panel')).toHaveCount(0);
}

const ENDPOINT = 'https://api.example.invalid/v1/chat/completions';

function sseBody(answer: string): string {
  const frames = [`data: ${JSON.stringify({ choices: [{ delta: { content: answer }, index: 0 }] })}\n\n`];
  frames.push(
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], usage: { prompt_tokens: 100, completion_tokens: 10 } })}\n\n`,
  );
  frames.push('data: [DONE]\n\n');
  return frames.join('');
}

async function configureConnection(page: Page): Promise<void> {
  await clickMenuItem(page, 'connection-settings');
  await page.getByTestId('connection-base-url').fill('https://api.example.invalid/v1');
  await page.getByTestId('connection-model').fill('gpt-test');
  await page.getByTestId('connection-api-key').fill('sk-test-0123456789abcdef');
  await page.getByTestId('connection-save').click();
  await expect(page.getByTestId('connection-save-state')).toContainText('保存しました');
  await page.getByTestId('connection-close').click();
}

test.describe('WO-UAT-04 — workspace execution and simplified AI configuration', () => {
  test.beforeAll(() => {
    fs.mkdirSync(OUT, { recursive: true });
  });

  test('QA-01: one mode button, six entries in its modal, no chips, no duplicate in the kebab', async ({ page }) => {
    await page.goto('#/shiori');
    await expect(page.getByTestId('mode-button')).toBeVisible();
    await expect(page.locator('.tool-chip')).toHaveCount(0);
    await expect(page.locator('.tool-switcher')).toHaveCount(0);

    await page.getByTestId('kebab-button').click();
    await expect(page.getByTestId('kebab-menu')).toBeVisible();
    // The menu no longer repeats the six tools.
    await expect(page.getByTestId('kebab-menu').getByTestId('tab-yayoi')).toHaveCount(0);
    await expect(page.getByTestId('kebab-menu').getByRole('menuitem', { name: /弥生/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.getByTestId('mode-button').click();
    await expect(page.getByTestId('mode-modal')).toBeVisible();
    for (const tool of ['shiori', 'yayoi', 'kozue', 'haruhi', 'kotoha', 'takane']) {
      await expect(page.getByTestId(`mode-option-${tool}`)).toBeVisible();
    }
    await expect(page.getByTestId('mode-option-shiori')).toHaveAttribute('aria-current', 'true');
    await page.getByTestId('mode-option-kozue').click();
    await expect(page.getByTestId('mode-modal')).toHaveCount(0);
    await expect(page.getByTestId('mode-button')).toHaveAttribute('data-tool', 'kozue');
    await expect(page).toHaveURL(/#\/kozue/);
    await page.screenshot({ path: path.join(OUT, 'qa01-mode-modal-1440.png') });
  });

  test('QA-02: a tool switch keeps the other tool draft and selection', async ({ page }) => {
    await page.goto('#/shiori');
    const editor = page.getByTestId('source-editor');
    await editor.fill(UTIL);
    await expect(page.getByTestId('shiori-preview')).toContainText('double');
    const shioriValue = await editor.inputValue();

    await switchTool(page, 'yayoi');
    await expect(page.getByTestId('mode-button')).toHaveAttribute('data-tool', 'yayoi');
    await switchTool(page, 'shiori');
    await expect(page.getByTestId('source-editor')).toHaveValue(shioriValue);
    await expect(page.getByTestId('shiori-preview')).toContainText('double');
  });

  test('QA-03: connection settings are two three-field profiles and nothing else', async ({ page }) => {
    await page.goto('#/shiori');
    await clickMenuItem(page, 'connection-settings');
    const modal = page.getByTestId('connection-modal');
    await expect(modal).toBeVisible();

    // LLM: base URL, model, key.
    await expect(page.getByTestId('connection-base-url')).toBeVisible();
    await expect(page.getByTestId('connection-model')).toBeVisible();
    await expect(page.getByTestId('connection-api-key')).toBeVisible();
    // Embedding: the same three, independent.
    await expect(page.getByTestId('embedding-base-url')).toBeVisible();
    await expect(page.getByTestId('embedding-model')).toBeVisible();
    await expect(page.getByTestId('embedding-api-key')).toBeVisible();

    // None of the ten removed controls remains.
    for (const removed of [
      'connection-temperature',
      'connection-contextLimit',
      'connection-maxInputTokens',
      'connection-maxOutputTokens',
      'connection-fewShotTokenBudget',
      'connection-timeout-seconds',
      'connection-streaming',
      'connection-structured-output',
      'connection-strategy',
      'connection-provider',
      'connection-profiles',
      'connection-redaction-policy',
    ]) {
      await expect(page.getByTestId(removed), removed).toHaveCount(0);
    }

    // The key fields are masks, and neither is stored with the settings.
    await expect(page.getByTestId('connection-api-key')).toHaveAttribute('type', 'password');
    await expect(page.getByTestId('embedding-api-key')).toHaveAttribute('type', 'password');
    await page.getByTestId('connection-key-reveal').click();
    await expect(page.getByTestId('connection-api-key')).toHaveAttribute('type', 'text');
    await page.screenshot({ path: path.join(OUT, 'qa03-connection-1440.png') });
  });

  test('QA-04: a project run reflects a subfolder dependency in its result and trace', async ({ page }) => {
    await page.goto('#/shiori');
    await importZip(
      page,
      'account-service.zip',
      await projectZip(
        { 'src/util.ts': UTIL, 'src/nested/main.ts': MAIN, 'docs/README.md': README },
        { 'src/logo.png': 'binary' },
      ),
    );
    await expect(page.getByTestId('project-summary')).toContainText('ファイル 3');
    await expect(page.getByTestId('project-workspace')).toContainText('folder:account-service');

    await page.getByTestId('project-tool').selectOption('shiori');
    await selectProjectFile(page, 'src/nested/main.ts');
    await expect(page.getByTestId('project-dependencies')).toContainText('src/util.ts');
    await expect(page.getByTestId('project-dependencies')).toContainText('resolved');

    await page.getByTestId('project-run').click();
    await expect(page.getByTestId('project-run-summary')).toContainText('folder:account-service');
    const trace = page.getByTestId('project-trace');
    await expect(trace).toBeVisible();
    await expect(trace).toContainText('src/nested/main.ts');
    await expect(trace).toContainText('src/util.ts (dependency');
    await expect(trace).toContainText('revision');
    await expect(trace).toContainText('依存:');
    await page.screenshot({ path: path.join(OUT, 'qa04-project-trace-1440.png') });
  });

  test('QA-05: switching projects never mixes their contexts', async ({ page }) => {
    await page.goto('#/shiori');
    await importZip(page, 'account-service.zip', await projectZip({ 'src/util.ts': UTIL, 'src/nested/main.ts': MAIN }));
    await selectProjectFile(page, 'src/nested/main.ts');
    await page.getByTestId('project-run').click();
    await expect(page.getByTestId('project-trace')).toContainText('src/util.ts');
    const revisionA = await page.getByTestId('project-workspace').getAttribute('data-revision');
    await closePanel(page);

    // A second, unrelated project.
    await importZip(
      page,
      'billing-service.zip',
      await projectZip({ 'app/charge.py': 'def charge(amount):\n    return amount > 0\n' }),
    );
    await expect(page.getByTestId('project-workspace')).toContainText('folder:billing-service');
    const revisionB = await page.getByTestId('project-workspace').getAttribute('data-revision');
    expect(Number(revisionB)).toBeGreaterThan(Number(revisionA));
    await expect(page.getByTestId('project-trace')).toHaveCount(0);

    await selectProjectFile(page, 'app/charge.py');
    await page.getByTestId('project-run').click();
    const trace = page.getByTestId('project-trace');
    await expect(trace).toContainText('folder:billing-service');
    await expect(trace).not.toContainText('account-service');
    await expect(trace).not.toContainText('src/util.ts');
  });

  test('QA-06: a tool AI preview carries the project context of the opened file', async ({ page }) => {
    await page.goto('#/shiori');
    await importZip(page, 'account-service.zip', await projectZip({ 'src/util.ts': UTIL, 'src/nested/main.ts': MAIN }));
    await closePanel(page);

    // Open the file from the workspace into the editor (the focus seed).
    await openWorkspaceFile(page, 'src/nested/main.ts');
    await expect(page.getByTestId('source-editor')).toHaveValue(MAIN);

    await configureConnection(page);
    await setEngineMode(page, 'b');
    await page.getByTestId('hybrid-open').click();
    await expect(page.getByTestId('hybrid-preview')).toBeVisible();
    await expect(page.getByTestId('hybrid-project-context')).toContainText('folder:account-service');
    await expect(page.getByTestId('hybrid-project-files')).toContainText('src/nested/main.ts');
    await expect(page.getByTestId('hybrid-project-files')).toContainText('src/util.ts');
    await expect(page.getByTestId('hybrid-body-params')).toContainText('Temperature 0.2');
    await page.screenshot({ path: path.join(OUT, 'qa06-hybrid-project-1440.png') });
    await page.getByTestId('hybrid-cancel').click();
  });

  test('QA-06b: an approved project request sends the project bundle, not one file', async ({ page }) => {
    await page.goto('#/shiori');
    await importZip(page, 'account-service.zip', await projectZip({ 'src/util.ts': UTIL, 'src/nested/main.ts': MAIN }));
    await closePanel(page);
    await openWorkspaceFile(page, 'src/nested/main.ts');
    await configureConnection(page);
    await setEngineMode(page, 'b');

    let sent: { messages?: Array<{ role: string; content: string }>; temperature?: number; stream?: boolean } | null = null;
    await page.route(ENDPOINT, async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
        body: sseBody(JSON.stringify({ version: 1, summary: 'ok', proposals: [], notes: [] })),
      });
    });

    await page.getByTestId('hybrid-open').click();
    await expect(page.getByTestId('hybrid-project-context')).toContainText('folder:account-service');
    await page.getByTestId('hybrid-consent').check();
    await page.getByTestId('hybrid-send').click();
    await expect(page.getByTestId('hybrid-result')).toBeVisible({ timeout: 30_000 });

    const payload = sent as { messages?: Array<{ role: string; content: string }>; temperature?: number; stream?: boolean } | null;
    const user = payload?.messages?.find((message) => message.role === 'user')?.content ?? '';
    // The approved payload is the project bundle (both files), not the one editor file.
    expect(user).toContain('src/nested/main.ts');
    expect(user).toContain('src/util.ts');
    expect(user).toContain('PROJECT FACTS');
    expect(payload?.temperature).toBe(0.2);
    await page.screenshot({ path: path.join(OUT, 'qa06b-project-send-1440.png') });
  });

  test('QA-07: embedding asks before sending and falls back locally', async ({ page }) => {
    await page.goto('#/shiori');
    await importZip(page, 'account-service.zip', await projectZip({ 'src/util.ts': UTIL, 'src/nested/main.ts': MAIN }));
    await page.getByTestId('project-symbol-query').fill('double');
    // No embedding profile: the local search answers, nothing is sent.
    await page.getByTestId('project-semantic').click();
    await page.getByTestId('project-semantic-local').click();
    await expect(page.getByTestId('project-semantic-result')).toHaveAttribute('data-state', 'unconfigured');
    await expect(page.getByTestId('project-semantic-result')).toContainText('src/util.ts');

    // With a profile, an approved call is attempted and a failure falls back.
    await closePanel(page);
    await clickMenuItem(page, 'connection-settings');
    await page.getByTestId('embedding-base-url').fill('https://api.example.invalid/v1');
    await page.getByTestId('embedding-model').fill('text-embedding-3-small');
    await page.getByTestId('embedding-api-key').fill('sk-embed-0123');
    await page.getByTestId('embedding-save').click();
    await expect(page.getByTestId('embedding-save-state')).toContainText('保存しました');
    await page.getByTestId('connection-close').click();

    let embeddingCalls = 0;
    await page.route('**/embeddings', async (route) => {
      embeddingCalls += 1;
      await route.abort();
    });
    await openProjectIntelligence(page);
    await page.getByTestId('project-symbol-query').fill('double');
    await page.getByTestId('project-semantic').click();
    await expect(page.getByTestId('project-semantic-consent')).toContainText('送信する対象');
    await expect(page.getByTestId('project-semantic-consent')).toContainText('src/util.ts');
    await page.getByTestId('project-semantic-approve').click();
    await expect(page.getByTestId('project-semantic-result')).toHaveAttribute('data-state', 'fallback');
    expect(embeddingCalls).toBeGreaterThan(0);
    await expect(page.getByTestId('project-semantic-result')).toContainText('src/util.ts');
  });

  test('QA-08: the mode modal and the project panel stay inside a 390 px viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await page.goto('#/shiori');
    await page.getByTestId('mode-button').click();
    await expect(page.getByTestId('mode-modal')).toBeInViewport();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
    await page.keyboard.press('Escape');

    await importZip(page, 'account-service.zip', await projectZip({ 'src/util.ts': UTIL, 'src/nested/main.ts': MAIN }));
    await expect(page.getByTestId('project-panel')).toBeInViewport();
    const panelOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(panelOverflow).toBeLessThanOrEqual(2);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('project-panel')).toHaveCount(0);
  });
});
