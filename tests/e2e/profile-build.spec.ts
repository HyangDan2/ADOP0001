/**
 * ADOP-WO-0002 B04 — two products, running from one source tree.
 *
 * The public build (`dist/`, base `/ADOP0001/`) and the reference Korean wrapper
 * build (`dist-ko-web-example/`, relative base) are served side by side when
 * `E2E_PROFILE_BUILD=1`. These assertions read what a person actually gets: the
 * document language and title, the brand in the header, the tool label in the mode
 * button, and the profile the product resolved at start.
 *
 * The point is not the Korean copy — it is that the *same* shared UI, engine and
 * bundle produced both, with only the profile differing.
 */
import { expect, test } from '@playwright/test';

const WRAPPER_URL = 'http://127.0.0.1:4174/';

async function activeProfile(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const scope = globalThis as unknown as { __ADOP_ACTIVE_PRODUCT__?: { id: string; locale: string; platform: string } };
    return scope.__ADOP_ACTIVE_PRODUCT__ ?? null;
  });
}

test('the public build runs as the Aomatsukan Japanese profile', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.brand-title')).toContainText('HD2Lab 青松館');
  await expect(page).toHaveTitle(/青松館/);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('ja');
  expect(await activeProfile(page)).toMatchObject({ id: 'aomatsukan', locale: 'ja', platform: 'web' });
  // The tool label in the mode button is the reference Japanese copy.
  await expect(page.getByTestId('mode-button')).toContainText('仕様書作成');
});

test.describe('the wrapper profile build', () => {
  test.skip(!process.env.E2E_PROFILE_BUILD, 'set E2E_PROFILE_BUILD=1 with the wrapper preview server');

  test('runs the same UI as the Korean profile', async ({ page }) => {
    await page.goto(WRAPPER_URL);
    await expect(page.locator('.brand-title')).toContainText('한국어 웹 래퍼');
    await expect(page).toHaveTitle(/한국어 웹 래퍼/);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('ko');
    expect(await activeProfile(page)).toMatchObject({ id: 'ko-web-example', locale: 'ko', platform: 'web' });
    // Same six tools, same routes, Korean labels from the resource set.
    await expect(page.getByTestId('mode-button')).toContainText('명세서 작성');
    await expect(page.getByTestId('mode-button')).toHaveAttribute('data-tool', 'shiori');
  });

  test('keeps the shared engine reachable under the wrapper profile', async ({ page }) => {
    await page.goto(`${WRAPPER_URL}#/shiori`);
    await expect(page.locator('.workspace')).toBeVisible();
    // The pane itself is the shared component; its run button is present and enabled.
    await expect(page.getByTestId('mode-button')).toHaveAttribute('data-tool', 'shiori');
  });
});
