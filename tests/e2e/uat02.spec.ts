/**
 * WO-UAT-02 — scoped QA gate for the workspace UX refinement and the Kotoha
 * document round trip (§8 QA-01 … QA-09).
 *
 * Every check runs against the real preview build and, for the Kotoha rows,
 * against files that were produced outside the app: `uat02-real-input.docx` is
 * written by python-docx and `uat02-notes.md` by hand. Sample generation alone
 * never counts as a conversion (PO §6), so the .docx bytes are read back from
 * disk and re-imported. Both fixtures live in the repository, which is what lets
 * the deploy gate run the same checks the local evidence was captured from. QA-10
 * (beta namespace and production artifact hash) is an ops check and runs outside
 * the browser.
 */
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import {
  openArtifactWorkspace,
  openDrawer,
  openProjectIntelligence,
  openPromptModal,
  toggleTheme,
} from './shellAccess';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = process.env.E2E_FIXTURES ?? path.resolve(HERE, '../fixtures/uat02');
const OUT = process.env.E2E_DOWNLOADS
  ? path.resolve(process.env.E2E_DOWNLOADS, 'adop0001-uat02')
  : path.resolve(HERE, '../../../downloads/adop0001-uat02');
const REAL_DOCX = path.join(FIXTURES, 'uat02-real-input.docx');
const REAL_MD = path.join(FIXTURES, 'uat02-notes.md');

const SOURCE = `export interface Ledger {
  id: string;
  amount: number;
}

export function addEntry(id: string, amount: number): Ledger {
  if (!id) throw new Error('id is required');
  return { id, amount };
}
`;

const problems: string[] = [];

function watch(page: Page) {
  const from = test.info().title.slice(0, 12);
  const record = (line: string) => problems.push(`[${from}] ${line.slice(0, 400)}`);
  page.on('pageerror', (error) => record(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') record(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? '';
    if (!failure.includes('ERR_ABORTED')) record(`requestfailed: ${request.url()} ${failure}`);
  });
}

async function noHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth, label).toBeLessThanOrEqual(metrics.innerWidth + 2);
}

/** Measures the open kebab menu: one line per item, inside the viewport. */
async function kebabMetrics(page: Page) {
  const menu = page.getByTestId('kebab-menu');
  await expect(menu).toBeVisible();
  return menu.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    // Direct children only: the theme row carries a switch button of its own.
    const items = Array.from(el.querySelectorAll<HTMLElement>(':scope > a, :scope > button, :scope > .menu-row'));
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      innerWidth: window.innerWidth,
      // The panel itself must never be scrolled sideways to reach a name.
      scrollsSideways: el.scrollWidth > el.clientWidth + 1,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      items: items.map((item) => {
        const style = getComputedStyle(item);
        const name = item.querySelector<HTMLElement>('.menu-jp') ?? item;
        return {
          text: (item.textContent ?? '').trim().slice(0, 24),
          nowrap: style.whiteSpace === 'nowrap',
          height: item.getBoundingClientRect().height,
          fontSize: Number.parseFloat(style.fontSize),
          nameText: (name.textContent ?? '').trim().slice(0, 24),
          // Only the description column may ellipsize; the Japanese name may not.
          nameClipped: name.scrollWidth > name.clientWidth + 1,
        };
      }),
    };
  });
}

/**
 * The loss confirmation only appears once the parser has walked the .docx, so it
 * is waited for rather than sampled; a document with nothing to loss never shows it.
 */
async function acceptLoss(page: Page) {
  const dialog = page.getByTestId('kotoha-loss-dialog');
  const appears = await dialog.waitFor({ state: 'visible', timeout: 20_000 }).then(() => true).catch(() => false);
  if (appears) {
    await page.getByTestId('kotoha-loss-continue').click();
    await expect(dialog).toHaveCount(0);
  }
}

test.describe('WO-UAT-02 — workspace UX and document round trip', () => {
  test.beforeAll(() => {
    fs.mkdirSync(OUT, { recursive: true });
    for (const fixture of [REAL_DOCX, REAL_MD]) {
      if (!fs.existsSync(fixture)) throw new Error(`missing fixture: ${fixture}`);
    }
  });

  test.afterAll(() => {
    if (problems.length) throw new Error(`Console/network problems were recorded:\n${problems.join('\n')}`);
  });

  test('QA-01: the drawer keeps its side form, carries both workspaces and preserves pane state', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    const editor = page.getByTestId('source-editor');
    await editor.fill(SOURCE);
    await expect(page.getByTestId('shiori-preview')).toContainText('addEntry', { timeout: 30_000 });

    await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'closed');
    await openDrawer(page);
    await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'open');
    await expect(page.getByTestId('workspace-rail')).toBeVisible();
    const drawerBox = await page.getByTestId('workspace-drawer').boundingBox();
    expect(drawerBox?.x, 'the drawer stays on the left edge').toBeLessThanOrEqual(2);
    expect(drawerBox?.width ?? 0, 'the drawer stays a side panel').toBeLessThan(520);

    // §1: the duplicate entry points are gone — the kebab no longer opens the
    // workspace, the analysis or the prompt settings.
    await page.getByTestId('kebab-button').click();
    for (const gone of ['artifact-workspace-open', 'project-intelligence-open', 'prompt-open']) {
      await expect(page.getByTestId(gone), gone).toHaveCount(0);
    }
    await page.keyboard.press('Escape');

    // The artifact workspace is reached from the drawer only, and it opens as a
    // sheet at the drawer edge rather than a centred full-screen dialog.
    await openArtifactWorkspace(page);
    const sheet = page.getByTestId('artifact-workspace');
    await expect(sheet).toBeVisible();
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox?.x, 'the workspace sheet is anchored to the left edge').toBeLessThanOrEqual(2);
    expect(sheetBox?.y, 'the workspace sheet is not a centred card').toBeLessThanOrEqual(2);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await openProjectIntelligence(page);
    await expect(page.getByTestId('project-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('project-panel')).toHaveCount(0);

    // Input, output and the selected tool survived the whole detour.
    await expect(editor).toHaveValue(SOURCE);
    await expect(page.getByTestId('shiori-preview')).toContainText('addEntry');
    // The switcher is a nav of buttons, so the selected tool is marked with aria-current.
    await expect(page.getByTestId('tab-shiori')).toHaveAttribute('aria-current', 'true');
    await page.screenshot({ path: path.join(OUT, 'qa01-drawer-1440.png') });
  });

  test('QA-02: kebab menu names stay on one line and inside the viewport at 320/390/1440', async ({ page }) => {
    watch(page);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width < 600 ? 780 : 900 });
      await page.goto('#/shiori');
      await page.getByTestId('kebab-button').click();
      const menu = await kebabMetrics(page);
      expect(menu.items.length, `${width}: the menu has items`).toBeGreaterThan(3);
      expect(menu.left, `${width}: left edge`).toBeGreaterThanOrEqual(0);
      expect(menu.right, `${width}: the menu must not cross the viewport edge`).toBeLessThanOrEqual(width + 1);
      expect(menu.scrollsSideways, `${width}: a name is hidden behind the panel edge (${menu.scrollWidth}/${menu.clientWidth})`).toBe(false);
      let smallest = Number.POSITIVE_INFINITY;
      for (const item of menu.items) {
        expect(item.nowrap, `${width}: ${item.text} must not wrap`).toBe(true);
        expect(item.nameClipped, `${width}: the name ${item.nameText} is cut off`).toBe(false);
        smallest = Math.min(smallest, item.fontSize);
      }
      // §2: the Japanese names are kept, so the fix may not be a smaller font.
      expect(smallest, `${width}: the menu text was shrunk instead of widened`).toBeGreaterThanOrEqual(12);
      await page.screenshot({ path: path.join(OUT, `qa02-kebab-${width}.png`) });
      await page.keyboard.press('Escape');
    }
  });

  test('QA-03: the theme slide toggle switches in place and survives a reload', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    // A page-level marker proves the switch never reloads the document.
    await page.evaluate(() => {
      (window as unknown as { __uat02: string }).__uat02 = 'alive';
    });

    await page.getByTestId('kebab-button').click();
    const toggle = page.getByTestId('theme-toggle');
    await expect(toggle).toHaveAttribute('role', 'switch');
    await expect(toggle.locator('.theme-switch-icon.moon')).toHaveCount(1);
    await expect(toggle.locator('.theme-switch-icon.sun')).toHaveCount(1);
    const before = (await page.locator('html').getAttribute('data-theme')) ?? 'dark';
    await toggle.click();
    const after = before === 'dark' ? 'light' : 'dark';
    await expect(page.locator('html')).toHaveAttribute('data-theme', after);
    expect(await page.evaluate(() => (window as unknown as { __uat02?: string }).__uat02)).toBe('alive');
    // The menu closed on choice, like every other item.
    await expect(page.getByTestId('kebab-menu')).toHaveCount(0);
    await page.screenshot({ path: path.join(OUT, `qa03-theme-${after}.png`) });

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', after);
    await page.getByTestId('kebab-button').click();
    await expect(page.getByTestId('theme-toggle')).toHaveAttribute(
      'aria-checked',
      after === 'light' ? 'true' : 'false',
    );
    // Back to where the rest of the suite expects to start.
    await toggleTheme(page);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', before);
  });

  test('QA-04: one language dropdown in the source header, and switching it keeps the text', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    const editor = page.getByTestId('source-editor');
    await editor.fill(SOURCE);
    const select = page.getByTestId('source-language-shiori');
    await expect(select).toBeVisible();
    const headOrder = await page.getByTestId('pane-shiori-input').locator('.pane-head > *').evaluateAll(
      (nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? node.className),
    );
    // §4 order: Source Input title | Language | Prompt | the tool's own actions.
    expect(headOrder[0], 'the pane title stays first').toBe('pane-title');
    expect(headOrder[1], 'the language dropdown follows the title').toBe('source-language-box-shiori');
    expect(headOrder[2], 'the prompt button sits left of the existing actions').toBe('prompt-open-shiori');

    const shown = await select.inputValue();
    expect(shown, 'the dropdown shows the resolved language').not.toBe('');
    const options = await select.locator('option').allInnerTexts();
    expect(options.length, 'every supported language stays reachable').toBeGreaterThanOrEqual(8);
    for (const label of ['Python', 'TypeScript', 'Go']) {
      expect(options, label).toContain(label);
    }

    const nameSlot = page.getByTestId('pane-shiori-input').locator('.pane-foot span').first();
    const nameBefore = (await nameSlot.innerText()).trim();
    const before = await editor.inputValue();
    await select.selectOption({ label: 'Python' });
    await expect(select).toHaveValue('python');
    await expect(editor).toHaveValue(before);
    const nameAfter = (await nameSlot.innerText()).trim();
    expect(nameAfter, 'choosing a language renames the source, it does not rewrite it').toBe(
      `${nameBefore.replace(/\.[^.]+$/, '')}.py`,
    );
    expect(nameAfter).not.toBe(nameBefore);
    await expect(page.getByTestId('status-message')).toHaveAttribute('data-state', 'ok');
    await page.screenshot({ path: path.join(OUT, 'qa04-language-python.png') });
  });

  test('QA-05: the prompt modal opens from the source header and keeps its settings', async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/shiori');
    const editor = page.getByTestId('source-editor');
    await editor.fill(SOURCE);
    await expect(page.getByTestId('prompt-pane')).toHaveCount(0);

    await openPromptModal(page, 'shiori');
    await expect(page.getByTestId('prompt-instruction')).toBeVisible();
    await expect(page.getByTestId('prompt-static-note')).toBeVisible();
    await page.getByTestId('prompt-instruction').fill('Keep the exported names unchanged and add no dependencies.');
    await page.getByTestId('prompt-modal-close').click();
    await expect(page.getByTestId('prompt-modal')).toHaveCount(0);

    // The pane underneath kept both the source and the prompt text.
    await expect(page.getByTestId('source-editor')).toHaveValue(SOURCE);
    await openPromptModal(page, 'shiori');
    await expect(page.getByTestId('prompt-instruction')).toHaveValue(
      'Keep the exported names unchanged and add no dependencies.',
    );

    // The few-shot manager still opens from inside the modal, and the header
    // counter still follows it.
    await page.getByTestId('prompt-manage').click();
    await expect(page.getByTestId('fewshot-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('fewshot-modal')).toHaveCount(0);
    await page.screenshot({ path: path.join(OUT, 'qa05-prompt-modal.png') });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('prompt-modal')).toHaveCount(0);

    // §5: the duplicated prompt entry inside the information modal is gone.
    await page.getByTestId('kebab-button').click();
    await page.getByTestId('help-button').click();
    await expect(page.getByTestId('info-tab-prompt')).toHaveCount(0);
    await expect(page.getByTestId('info-tab-overview')).toBeVisible();
    await expect(page.getByTestId('info-tab-about')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('QA-06/QA-07/QA-08: a real .docx converts to Markdown, edits convert back, and the round trip is reported', async ({
    page,
  }) => {
    watch(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('#/kotoha');
    const editor = page.getByTestId('source-editor');

    // --- 6.1 DOCX → Markdown, from a file this app did not write -------------
    await page.getByTestId('kotoha-file').setInputFiles(REAL_DOCX);
    await acceptLoss(page);
    await expect(editor).toHaveValue(/Quarterly Infrastructure Review/, { timeout: 30_000 });
    const decomposed = await editor.inputValue();
    expect(decomposed).toMatch(/^# Quarterly Infrastructure Review/m);
    expect(decomposed).toMatch(/## Access Gateway Status/);
    expect(decomposed).toMatch(/### Follow-up Items/);
    expect(decomposed).toMatch(/- Rotate the beta deployment secret/);
    // The fixture table's header row is bold in Word, and the engine keeps that run property.
    expect(decomposed).toMatch(/\|\s*\*\*Layer\*\*\s*\|\s*\*\*Owner\*\*\s*\|/);
    expect(decomposed).toContain('kubectl rollout status deployment/adop0001-beta');
    await expect(page.getByTestId('kotoha-warnings')).toBeVisible({ timeout: 10_000 });

    // --- edit, then convert without an automatic download --------------------
    await editor.fill(`${decomposed}\n## Added while editing\n\nThis heading was written in the editor.\n`);
    await expect(page.getByTestId('kotoha-convert-hint')).toBeVisible();
    await expect(page.getByTestId('kotoha-download')).toHaveCount(0);
    await page.getByTestId('kotoha-convert').click();
    await expect(page.getByTestId('kotoha-roundtrip')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('kotoha-convert-hint')).toHaveCount(0);
    await expect(page.getByTestId('status-message')).toHaveAttribute('data-state', 'ok');
    await page.screenshot({ path: path.join(OUT, 'qa06-kotoha-converted.png') });

    // --- 6.1 edited Markdown downloads as .md -------------------------------
    await page.getByTestId('kotoha-export').click();
    const [markdownFile] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-markdown').click(),
    ]);
    const mdPath = path.join(OUT, markdownFile.suggestedFilename());
    await markdownFile.saveAs(mdPath);
    const written = fs.readFileSync(mdPath, 'utf8');
    expect(written).toContain('## Added while editing');
    expect(written).toContain('| **Layer** | **Owner** | **State** |');
    await expect(page.getByTestId('export-feedback')).toHaveAttribute('data-kind', 'ok');
    // The export dialog stays open after a download, so it is closed before the pane underneath is used again.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('export-modal')).toHaveCount(0);

    // --- 6.2 Markdown → DOCX, from a Markdown file typed outside the app ----
    await page.getByTestId('kotoha-md-file').setInputFiles(REAL_MD);
    await expect(editor).toHaveValue(/Beta Handover Notes/, { timeout: 15_000 });
    expect(await editor.inputValue()).not.toContain('Quarterly Infrastructure Review');
    // Importing a body invalidates the previous artifact, so the download is gone until it is converted again.
    await expect(page.getByTestId('kotoha-convert-hint')).toBeVisible();
    await expect(page.getByTestId('kotoha-download')).toHaveCount(0);
    await page.getByTestId('kotoha-convert').click();
    await expect(page.getByTestId('kotoha-convert-hint')).toHaveCount(0);
    await expect(page.getByTestId('status-message')).toHaveAttribute('data-state', 'ok');
    const [docxFile] = await Promise.all([
      page.waitForEvent('download'),
      // The download control stays disabled while a conversion is running, so clicking it waits for the result.
      page.getByTestId('kotoha-download').click(),
    ]);
    const docxPath = path.join(OUT, docxFile.suggestedFilename());
    await docxFile.saveAs(docxPath);
    const bytes = fs.readFileSync(docxPath);
    expect(bytes.subarray(0, 2).toString('latin1'), 'the download is a real OOXML package').toBe('PK');
    expect(bytes.length, 'the rebuilt document is not empty').toBeGreaterThan(4_000);
    const zip = await JSZip.loadAsync(bytes);
    expect(Object.keys(zip.files).length, 'the package has parts').toBeGreaterThan(4);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    expect(documentXml, 'word/document.xml is present').toBeTruthy();
    expect(documentXml).toContain('Beta Handover Notes');
    expect(documentXml).toContain('Convert the Markdown');
    expect(documentXml).toContain('Re-import it and read the round-trip report');
    expect(await zip.file('[Content_Types].xml')?.async('string')).toContain('wordprocessingml.document.main+xml');

    // --- 6.3 re-import what the browser just wrote and compare -------------
    await page.getByTestId('kotoha-file').setInputFiles(docxPath);
    await acceptLoss(page);
    await expect(editor).toHaveValue(/Beta Handover Notes/, { timeout: 30_000 });
    const reimported = await editor.inputValue();
    expect(reimported).toMatch(/^# Beta Handover Notes/m);
    expect(reimported).toMatch(/## Checks/);
    expect(reimported).toMatch(/\|\s*Item\s*\|\s*Owner\s*\|\s*State\s*\|/);
    expect(reimported).toMatch(/- Workspace drawer and kebab menu/);
    const check = page.getByTestId('kotoha-roundtrip-check');
    await expect(check).toBeVisible({ timeout: 15_000 });
    await expect(check).toContainText('往復チェック');
    await expect(check).toContainText(docxFile.suggestedFilename());
    for (const row of ['headings', 'paragraphs', 'listItems', 'tables', 'codeBlocks', 'markers']) {
      await expect(page.getByTestId(`kotoha-roundtrip-${row}`), row).toContainText(/一致|[+-]\d+/);
    }
    await page.screenshot({ path: path.join(OUT, 'qa08-roundtrip-check.png') });
    await page.getByTestId('kotoha-roundtrip-dismiss').click();
    await expect(check).toHaveCount(0);
  });

  test('QA-09: 320 and 390 render the drawer, the kebab and the prompt modal without overflow', async ({ page }) => {
    watch(page);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 780 });
      await page.goto('#/kotoha');
      // The previous width left a document in storage, and Kotoha restores it on
      // load, so the pane starts in its loaded state rather than the empty one.
      if (await page.getByTestId('kotoha-reset').isVisible().catch(() => false)) {
        await page.getByTestId('kotoha-reset').click();
        await expect(page.getByTestId('kotoha-sample')).toBeVisible();
      }
      await page.getByTestId('kotoha-sample').click();
      await expect(page.getByTestId('source-editor')).toHaveValue(/Kotoha Round-Trip Sample/, { timeout: 30_000 });

      await openDrawer(page);
      await expect(page.getByTestId('drawer-artifacts')).toBeVisible();
      await noHorizontalOverflow(page, `${width}: drawer open`);
      await page.screenshot({ path: path.join(OUT, `qa09-drawer-${width}.png`) });
      await page.keyboard.press('Escape');
      await page.getByTestId('workspace-toggle').click();

      await page.getByTestId('kebab-button').click();
      const menu = await kebabMetrics(page);
      expect(menu.right, `${width}: kebab inside the viewport`).toBeLessThanOrEqual(width + 1);
      await page.screenshot({ path: path.join(OUT, `qa09-kebab-${width}.png`) });
      await page.keyboard.press('Escape');

      await page.getByTestId('prompt-open-kotoha').click();
      await expect(page.getByTestId('prompt-modal')).toBeVisible();
      await noHorizontalOverflow(page, `${width}: prompt modal open`);
      await page.screenshot({ path: path.join(OUT, `qa09-prompt-${width}.png`) });
      await page.getByTestId('prompt-modal-close').click();

      // The mobile overlay form of the workspace sheet stays usable, too.
      await openArtifactWorkspace(page);
      await expect(page.getByTestId('artifact-workspace')).toBeVisible();
      await noHorizontalOverflow(page, `${width}: artifact workspace`);
      await page.screenshot({ path: path.join(OUT, `qa09-workspace-${width}.png`) });
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('artifact-workspace')).toHaveCount(0);
    }
  });
});
