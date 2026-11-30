/**
 * WO-UAT-03 — scoped QA gate for the workspace-centric consolidation (§1 … §7).
 *
 * QA-01 one sample entry point, no sample controls in any pane
 * QA-02 overlay drawer that never moves the panes
 * QA-03 sample projects load through the workspace import & index pipeline
 * QA-04 hierarchical projects: subfolders, file → editor binding, detected language
 * QA-05 Kotoha DOCX/Markdown sample projects and the existing round trip
 * QA-06 source header keeps only the prompt button (clear still reachable)
 * QA-07 output header: diagnosis modal, AI supplement modal, export
 * QA-08 workspace file properties carry the manual language override
 * QA-09 320/390 keep the drawer, the modal and the panes inside the viewport
 */
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  loadKotohaSample,
  loadSampleProject,
  loadTakaneSample,
  openDrawer,
  openWorkspaceFile,
  openWorkspaceFiles,
  setEngineMode,
} from './shellAccess';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.E2E_DOWNLOADS
  ? path.resolve(process.env.E2E_DOWNLOADS, 'adop0001-uat03')
  : path.resolve(HERE, '../../../downloads/adop0001-uat03');

const TOOLS = ['shiori', 'yayoi', 'kozue', 'haruhi', 'kotoha', 'takane'] as const;

const problems: string[] = [];

function watch(page: Page) {
  const from = test.info().title.slice(0, 12);
  const record = (line: string) => problems.push(`[${from}] ${line.slice(0, 400)}`);
  page.on('pageerror', (error) => record(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') record(`console: ${message.text()}`);
  });
}

async function noHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth, label).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

test.describe('WO-UAT-03 — workspace-centric UI', () => {
  test.beforeAll(() => {
    fs.mkdirSync(OUT, { recursive: true });
  });

  test.afterAll(() => {
    if (problems.length) throw new Error(`Console/network problems were recorded:\n${problems.join('\n')}`);
  });

  test('QA-01: the workspace drawer is the only sample entry point, in every tool', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tool of TOOLS) {
      await page.goto(`#/${tool}`);
      const input = page.getByTestId(`pane-${tool === 'kotoha' ? 'kotoha-document' : tool === 'takane' ? 'takane-spec' : `${tool}-input`}`);
      await expect(input).toBeVisible();
      // No language dropdown, no sample buttons, no pane-local file picker.
      for (const gone of [
        `source-language-${tool}`,
        `source-language-box-${tool}`,
        `${tool}-open`,
        'kotoha-file',
        'kotoha-md-file',
        'kotoha-bundle-file',
        'kotoha-file-empty',
        'kotoha-sample',
        'takane-sample-payment-service.spec.md',
        'takane-load-shiori',
      ]) {
        await expect(page.getByTestId(gone), `${tool}: ${gone}`).toHaveCount(0);
      }
      await expect(input.getByText('サンプル', { exact: true })).toHaveCount(0);
    }
    // The single entry point lives in the drawer and opens the modal.
    await openDrawer(page);
    await page.getByTestId('drawer-samples').click();
    await expect(page.getByTestId('sample-modal')).toBeVisible();
    await page.getByTestId('sample-close').click();
    await expect(page.getByTestId('sample-modal')).toHaveCount(0);
    await page.screenshot({ path: path.join(OUT, 'qa01-sample-entry.png') });
  });

  test('QA-02: the drawer overlays the input panel and leaves the split untouched', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'closed');
    const input = page.getByTestId('pane-shiori-input');
    const output = page.getByTestId('pane-shiori-output');
    await expect(output).toBeVisible();
    const before = { input: await input.boundingBox(), output: await output.boundingBox() };

    await openDrawer(page);
    await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'open');
    // The overlay slides in; measure it once it has arrived.
    await expect
      .poll(async () => (await page.getByTestId('workspace-drawer').boundingBox())?.x ?? -999)
      .toBeGreaterThanOrEqual(0);
    const drawerBox = await page.getByTestId('workspace-drawer').boundingBox();
    // Overlay, not push: the drawer starts at the left edge and covers the input pane.
    expect(drawerBox?.x ?? -1).toBeLessThanOrEqual(2);
    const drawerRight = (drawerBox?.x ?? 0) + (drawerBox?.width ?? 0);
    expect(drawerRight, 'the drawer sits over the input pane').toBeGreaterThan(before.input!.x);

    // Nothing under the drawer moved: no reflow, no resize, no second layout.
    const during = { input: await input.boundingBox(), output: await output.boundingBox() };
    expect(during.input).toEqual(before.input);
    expect(during.output).toEqual(before.output);
    await expect(page.getByTestId('drawer-backdrop')).toBeVisible();
    await page.screenshot({ path: path.join(OUT, 'qa02-overlay-1440.png') });

    // Closing through the backdrop keeps the same geometry.
    await page.getByTestId('drawer-backdrop').click({ position: { x: 1200, y: 600 } });
    await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'closed');
    const after = { input: await input.boundingBox(), output: await output.boundingBox() };
    expect(after.input).toEqual(before.input);
    expect(after.output).toEqual(before.output);

    // The split ration survives a close/open cycle: the divider still moves it.
    const divider = page.getByTestId('pane-divider');
    const track = await divider.boundingBox();
    await page.mouse.move((track?.x ?? 0) + 6, (track?.y ?? 0) + 100);
    await page.mouse.down();
    await page.mouse.move((track?.x ?? 0) + 160, (track?.y ?? 0) + 100, { steps: 6 });
    await page.mouse.up();
    const widened = await input.boundingBox();
    expect(widened!.width).toBeGreaterThan(before.input!.width);
    await openDrawer(page);
    await page.getByTestId('drawer-backdrop').click({ position: { x: 1200, y: 600 } });
    expect((await input.boundingBox())!.width).toBeCloseTo(widened!.width, 0);
  });

  test('QA-03: a sample becomes a workspace project, indexed before any editor is touched', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    const editor = page.getByTestId('source-editor');
    const before = await editor.inputValue();

    await loadSampleProject(page, { tool: 'shiori', type: 'code', language: 'typescript', project: 'shiori-payment-service' });
    // Loaded as a project: the explorer shows the folder, and no editor was rewritten.
    await expect(page.getByTestId('workspace-project')).toContainText('payment-service');
    await expect(page.locator('[data-testid="workspace-dir"][data-path="payment-service/src"]')).toBeVisible();
    expect(await editor.inputValue()).toBe(before);
    await expect(page.getByTestId('sample-notice')).toContainText('索引');

    // The project analysis panel indexes it (symbols + dependencies).
    await openDrawer(page);
    await page.getByTestId('drawer-project').click();
    await expect(page.getByTestId('project-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('project-panel')).toHaveCount(0);
    await page.screenshot({ path: path.join(OUT, 'qa03-project-loaded.png') });
  });

  test('QA-04: subfolders browse, a file binds to the editor and its language comes from the extension', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    await loadSampleProject(page, { tool: 'shiori', type: 'code', language: 'python', project: 'shiori-account-service' });
    await openDrawer(page);
    // The project is hierarchical: README, src, tests, docs are separate folders.
    for (const dir of ['account-service/docs', 'account-service/src', 'account-service/tests']) {
      await expect(page.locator(`[data-testid="workspace-dir"][data-path="${dir}"]`)).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await page.getByTestId('workspace-toggle').click();

    await openWorkspaceFile(page, 'account-service/src/account_service.py');
    await expect(page.getByTestId('source-editor')).toHaveValue(/MAX_RETRIES = 3/, { timeout: 15_000 });
    // The specification detects Python from the file name, not from a dropdown.
    await page.getByTestId('shiori-tab-markdown').click();
    await expect(page.getByTestId('shiori-markdown')).toContainText('Language**: Python', { timeout: 20_000 });
    await page.screenshot({ path: path.join(OUT, 'qa04-file-binding.png') });
  });

  test('QA-05: Kotoha samples are real files in the project and the round trip still works', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/kotoha');
    await loadKotohaSample(page);
    await expect(page.getByTestId('source-editor')).toHaveValue(/Kotoha Round-Trip Sample/, { timeout: 30_000 });
    await expect(page.getByTestId('kotoha-panel')).toContainText('見出し1の色');

    // The generated .docx is the document itself, converted and exportable.
    await page.getByTestId('kotoha-convert').click();
    await expect(page.getByTestId('kotoha-roundtrip')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('kotoha-export').click();
    const [docx] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-docx').click()]);
    expect(docx.suggestedFilename()).toMatch(/\.docx$/);
    await page.keyboard.press('Escape');

    // The Markdown project writes an actual .md that can replace the body.
    await loadSampleProject(page, { tool: 'kotoha', type: 'markdown', project: 'kotoha-markdown' });
    await openWorkspaceFile(page, 'kotoha-sample/documents/sample.md');
    await expect(page.getByTestId('source-editor')).toHaveValue(/Kotoha Round-Trip Sample/, { timeout: 20_000 });
    await page.screenshot({ path: path.join(OUT, 'qa05-kotoha-samples.png') });
  });

  test('QA-06: the source header keeps only the prompt button and clearing stays reachable', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tool of ['shiori', 'yayoi', 'kozue', 'haruhi'] as const) {
      await page.goto(`#/${tool}`);
      const pane = page.getByTestId(`pane-${tool}-input`);
      const head = pane.locator('.pane-head > *');
      const order = await head.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? node.className));
      expect(order[0], `${tool}: title first`).toBe('pane-title');
      expect(order[1], `${tool}: the prompt button follows the title`).toBe(`prompt-open-${tool}`);
      expect(order.length, `${tool}: nothing else in the header`).toBe(2);
    }
    // Clear moved to the app menu and still empties the active input.
    await page.goto('#/shiori');
    const editor = page.getByTestId('source-editor');
    await expect(editor).not.toHaveValue('');
    await page.getByTestId('kebab-button').click();
    await page.getByTestId('clear-input').click();
    await expect(editor).toHaveValue('');
    await page.screenshot({ path: path.join(OUT, 'qa06-source-header.png') });
  });

  test('QA-07: diagnosis, AI supplement and export are output-header actions', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/haruhi');
    const output = page.getByTestId('pane-haruhi-output');
    const head = output.locator('.pane-head');
    await expect(head.getByTestId('diagnostics-open')).toBeVisible();
    await expect(head.getByTestId('hybrid-open')).toBeVisible();
    await expect(head.getByTestId('haruhi-export')).toBeVisible();
    // The always-visible panels are gone.
    await expect(page.getByTestId('hybrid-bar')).toHaveCount(0);

    // Mode A cannot send, so the action is present but disabled until the mode
    // is switched — the same contract the bar had.
    await expect(page.getByTestId('hybrid-open')).toBeDisabled();
    await setEngineMode(page, 'b');
    await expect(page.getByTestId('hybrid-open')).toBeEnabled();

    // Diagnosis opens in a modal with the engine's list (or an explicit empty note).
    await page.getByTestId('diagnostics-open').click();
    await expect(page.getByTestId('diagnostics-modal')).toBeVisible();
    await page.getByTestId('diagnostics-close').click();
    await expect(page.getByTestId('diagnostics-modal')).toHaveCount(0);

    // AI supplement opens its existing pre-flight modal, never a bar.
    await page.getByTestId('hybrid-open').click();
    await expect(page.getByTestId('hybrid-modal')).toBeVisible();
    await expect(page.getByTestId('hybrid-modal')).toContainText('AI 補完');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('hybrid-modal')).toHaveCount(0);
    await page.screenshot({ path: path.join(OUT, 'qa07-output-actions.png') });
  });

  test('QA-08: the workspace file property moves the language, and the display name follows', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    await loadSampleProject(page, { tool: 'shiori', type: 'code', language: 'typescript', project: 'shiori-payment-service' });
    await openWorkspaceFile(page, 'payment-service/src/payment-service.ts');
    // The property panel follows the file that was last opened from the explorer.
    await openDrawer(page);
    await expect(page.getByTestId('workspace-props')).toBeVisible();
    await expect(page.getByTestId('workspace-props')).toContainText('payment-service/src/payment-service.ts');
    await page.getByTestId('workspace-language').selectOption('javascript');
    await page.getByTestId('workspace-filter').fill('payment-service.js');
    await expect(page.locator('[data-testid="workspace-file"][data-path="payment-service/src/payment-service.js"]')).toBeVisible();
    await expect(page.locator('[data-testid="workspace-file"][data-path="payment-service/src/payment-service.ts"]')).toHaveCount(0);
    await page.screenshot({ path: path.join(OUT, 'qa08-language-override.png') });
  });

  test('QA-09: 320 and 390 keep the drawer, the modal and the panes inside the viewport', async ({ page }) => {
    watch(page);
    const fixture = path.resolve(HERE, '../fixtures/uat02/uat02-notes.md');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto('#/shiori');
      await openDrawer(page);
      await expect(page.getByTestId('drawer-samples')).toBeVisible();
      await noHorizontalOverflow(page, `${width}: drawer`);
      await page.getByTestId('drawer-samples').click();
      await expect(page.getByTestId('sample-modal')).toBeVisible();
      await noHorizontalOverflow(page, `${width}: sample modal`);
      await page.screenshot({ path: path.join(OUT, `qa09-sample-${width}.png`) });
      await page.getByTestId('sample-close').click();
      await page.keyboard.press('Escape');

      await openWorkspaceFiles(page, [fixture]);
      await openWorkspaceFile(page, 'uat02-notes.md');
      await noHorizontalOverflow(page, `${width}: file opened`);
    }
  });

  test('QA-10: the Takane specification project opens through the workspace', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/takane');
    await loadTakaneSample(page);
    await expect(page.getByTestId('source-editor')).toHaveValue(/Specification — payment-service/, { timeout: 20_000 });
    await expect(page.getByTestId('takane-output')).toBeVisible();
    await page.screenshot({ path: path.join(OUT, 'qa10-takane-spec.png') });
  });
});
