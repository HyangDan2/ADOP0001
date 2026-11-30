import { expect, type Page } from '@playwright/test';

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
