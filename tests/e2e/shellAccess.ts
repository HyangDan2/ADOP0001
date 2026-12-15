import { expect, type Locator, type Page } from '@playwright/test';

/**
 * WO-UAT-01 — the shell moved several controls into dropdowns:
 *
 *  - engine mode (Mode A / Mode B) lives in the status dropdown menu,
 *  - theme, few-shot and info entries live in the kebab menu.
 *
 * WO-UAT-02 — the prompt settings left the kebab and the info modal: every tool
 * carries a プロンプト button in its source pane header, and the artifact
 * workspace plus project analysis are reachable only from the drawer.
 *
 * These helpers open the right container first, so specs read as one action.
 */

/**
 * WO-UAT-04 §2 — the six tool chips are gone. The header shows the active mode
 * in one button; choosing another one goes through the mode modal. Every spec
 * that used to click `tab-<tool>` directly uses this helper instead.
 */
export async function switchTool(page: Page, toolId: string): Promise<void> {
  await page.getByTestId('mode-button').click();
  await expect(page.getByTestId('mode-modal')).toBeVisible();
  await page.getByTestId(`mode-option-${toolId}`).click();
  await expect(page.getByTestId('mode-modal')).toHaveCount(0);
  await expect(page.getByTestId('mode-button')).toHaveAttribute('data-tool', toolId);
}

export async function openStatusMenu(page: Page): Promise<void> {
  const chip = page.getByTestId('status-dropdown');
  if ((await chip.getAttribute('data-state')) !== 'open') await chip.click();
}

export async function setEngineMode(page: Page, mode: 'a' | 'b'): Promise<void> {
  await openStatusMenu(page);
  await page.getByTestId(`engine-mode-${mode}`).click();
  // The menu stays open after a choice, so close it before working on the pane
  // underneath — otherwise the dropdown intercepts clicks on the workspace.
  await page.keyboard.press('Escape');
}

/**
 * Switches the mode while a modal covers the header. The dropdown cannot be
 * opened through the backdrop with a real click, so the same two clicks are
 * dispatched on the controls — the mode row is what the test needs to change.
 */
export async function dispatchEngineMode(page: Page, mode: 'a' | 'b'): Promise<void> {
  await page.getByTestId('status-dropdown').dispatchEvent('click');
  await page.getByTestId(`engine-mode-${mode}`).dispatchEvent('click');
}

/** Opens the kebab menu and clicks one of its items (theme-toggle, fewshot-button, …). */
export async function clickMenuItem(page: Page, testId: string): Promise<void> {
  const kebab = page.getByTestId('kebab-button');
  // The button is a toggle: clicking it while the menu is open hides the item again.
  if ((await kebab.getAttribute('aria-expanded')) !== 'true') await kebab.click();
  await page.getByTestId(testId).click();
}

export async function toggleTheme(page: Page): Promise<void> {
  await clickMenuItem(page, 'theme-toggle');
}

/** Opens the unified info modal on a given tab via the kebab menu. */
export async function openInfoModal(page: Page, tab: 'overview' | 'about'): Promise<void> {
  await clickMenuItem(page, 'help-button');
  await page.getByTestId(`info-tab-${tab}`).click();
}

/** Opens the tool's own prompt / few-shot modal from its source pane header (WO-UAT-02 §5). */
export async function openPromptModal(page: Page, toolId: string): Promise<void> {
  await page.getByTestId(`prompt-open-${toolId}`).click();
  await expect(page.getByTestId('prompt-modal')).toBeVisible();
}

/** Opens the artifact workspace from the drawer (WO-UAT-02 §1: no second entry point). */
export async function openArtifactWorkspace(page: Page): Promise<void> {
  await openDrawer(page);
  await page.getByTestId('drawer-artifacts').click();
}

/** Opens the project analysis panel from the drawer (WO-UAT-02 §1). */
export async function openProjectIntelligence(page: Page): Promise<void> {
  await openDrawer(page);
  await page.getByTestId('drawer-project').click();
}

/** Opens the workspace drawer from the header toggle. */
export async function openDrawer(page: Page): Promise<void> {
  const toggle = page.getByTestId('workspace-toggle');
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
}

/* ------------------------------------------------------------------ */
/* WO-UAT-03 — every file and sample now enters through the Workspace  */
/* ------------------------------------------------------------------ */

export type FilePayloadLike = string | { name: string; mimeType: string; buffer: Buffer };

/**
 * Loads files into the Workspace through its own picker, then opens one from the
 * explorer — the path an operator takes now that the tool headers carry no file
 * buttons (WO-UAT-03 §6).
 */
export async function openWorkspaceFiles(page: Page, files: FilePayloadLike[]): Promise<void> {
  await openDrawer(page);
  const input: Locator = page.getByTestId('workspace-open-files').locator('input[type="file"]');
  await input.setInputFiles(files as Parameters<Locator['setInputFiles']>[0]);
  await expect(page.getByTestId('workspace-project')).toBeVisible({ timeout: 15_000 });
}

/** Opens one file from the open project, expanding the folders above it first. */
export async function openWorkspaceFile(page: Page, path: string): Promise<void> {
  await openDrawer(page);
  const file = page.locator(`[data-testid="workspace-file"][data-path="${path}"]`);
  if (!(await file.isVisible().catch(() => false))) {
    // The tree starts with the first two levels open; walk down the rest.
    const parts = path.split('/').slice(0, -1);
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const dirPath = parts.slice(0, depth).join('/');
      const dir = page.locator(`[data-testid="workspace-dir"][data-path="${dirPath}"]`);
      if (!(await dir.count())) continue;
      if ((await dir.getAttribute('aria-expanded')) !== 'true') await dir.click();
    }
  }
  await expect(file).toBeVisible({ timeout: 15_000 });
  await file.click();
  // Opening a file hands it to the pane and dismisses the overlay drawer.
  await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'closed');
}

/** Uploads a group of files and opens the one with this name. */
export async function openFileThroughWorkspace(page: Page, files: FilePayloadLike[], path?: string): Promise<void> {
  await openWorkspaceFiles(page, files);
  const first = files[0];
  const target = path ?? (typeof first === 'string' ? first.split('/').pop()! : first.name);
  await openWorkspaceFile(page, target);
}

export interface SampleSelection {
  tool: 'shiori' | 'yayoi' | 'kozue' | 'haruhi' | 'kotoha' | 'takane';
  type?: 'code' | 'spec' | 'docx' | 'markdown';
  language?: string;
  project?: string;
}

/** Opens the Sample Project Modal from the drawer and loads one project. */
export async function loadSampleProject(page: Page, selection: SampleSelection): Promise<void> {
  await openDrawer(page);
  await page.getByTestId('drawer-samples').click();
  const modal = page.getByTestId('sample-modal');
  await expect(modal).toBeVisible();
  await page.getByTestId(`sample-tool-${selection.tool}`).click();
  if (selection.type) await page.getByTestId(`sample-type-${selection.type}`).click();
  if (selection.language) await page.getByTestId('sample-language').selectOption(selection.language);
  if (selection.project) await page.getByTestId(`sample-project-${selection.project}`).click();
  await page.getByTestId('sample-load').click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('workspace-drawer')).toHaveAttribute('data-state', 'open');
  await expect(page.getByTestId('workspace-project')).toBeVisible({ timeout: 20_000 });
}

/** The Kotoha DOCX sample project, opened in the document pane. */
export async function loadKotohaSample(page: Page): Promise<void> {
  await loadSampleProject(page, { tool: 'kotoha', type: 'docx', project: 'kotoha-docx' });
  await openWorkspaceFile(page, 'kotoha-sample/documents/sample.docx');
  // The generated document carries preserved blocks, so the confirmation appears
  // whenever the parser finds something Markdown cannot express.
  const dialog = page.getByTestId('kotoha-loss-dialog');
  const appeared = await dialog.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false);
  if (appeared) {
    await page.getByTestId('kotoha-loss-continue').click();
    await expect(dialog).toHaveCount(0);
  }
}

/** The Takane payment-service specification project, opened in the spec pane. */
export async function loadTakaneSample(page: Page): Promise<void> {
  await loadSampleProject(page, { tool: 'takane', type: 'spec', project: 'takane-payment-service' });
  await openWorkspaceFile(page, 'payment-service-spec/docs/specification.md');
}


/** Reveals the output pane on the mobile (one-pane) layout. */
export async function showOutputPane(page: Page, width: number): Promise<void> {
  if (width >= 1024) return;
  await page.getByTestId('mobile-tab-output').click();
}

/** Reads the few-shot counter, which the compact header keeps inside the menu. */
export async function expectFewShotCount(page: Page, value: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.getByTestId('kebab-button').click();
        const text = (await page.getByTestId('fewshot-count').textContent())?.trim() ?? '';
        await page.keyboard.press('Escape');
        return text;
      },
      { timeout: 20_000 },
    )
    .toBe(value);
}
