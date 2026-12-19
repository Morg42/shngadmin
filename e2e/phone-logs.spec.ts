import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Log viewer on phones: the log gets the screen, controls are in the header row and one bar each. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

async function open(page: Page): Promise<void> {
  await mockApi(page);
  await page.goto('/logs/display');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.cm-line').first()).toBeVisible();
}

const headerButton = (page: Page, name: string) =>
  page.locator('.navbar').getByRole('button', { name, exact: true });

test('the log gets most of the screen', async ({ page }) => {
  await open(page);
  const log = (await page.locator('.cm-editor').boundingBox())!;
  expect(log.height).toBeGreaterThan(PHONE.height * 0.7);
  expect(log.y + log.height).toBeLessThanOrEqual(PHONE.height);
});

test('the name of the log is not cut off', async ({ page }) => {
  await open(page);
  const label = page.locator('.log-select .p-select-label').first();
  await expect(label).toHaveText('smarthome-warnings');
  expect(await label.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test('paging is in a bar below the log', async ({ page }) => {
  await open(page);
  const log = (await page.locator('.cm-editor').boundingBox())!;
  const bar = (await page.locator('.log-paging-bar').boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(log.y + log.height - 1);
  expect(bar.y + bar.height).toBeLessThanOrEqual(PHONE.height);
});

test('the filter opens from the header row and applies until it is cleared', async ({ page }) => {
  await open(page);
  const text = page.locator('#text_filter');
  await expect(text).toBeHidden();
  const all = await page.locator('.cm-content').innerText();

  await headerButton(page, 'Filter').click();
  await text.fill('no line has this text');
  await expect(page.locator('.cm-content')).not.toContainText(all.slice(0, 20));
  await headerButton(page, 'Filter').click();
  await expect(text).toBeHidden();
  await expect(headerButton(page, 'Filter'), 'shows that a filter applies').toHaveClass(
    /p-button-warn/,
  );

  await headerButton(page, 'Filter').click();
  await page.getByRole('button', { name: 'Filter Löschen' }).click();
  await expect(text).toHaveValue('');
  await expect(page.locator('.cm-content')).toContainText(all.slice(0, 20));
});

test('rare functions are in a menu with text', async ({ page }) => {
  await open(page);
  await headerButton(page, 'Weitere Aktionen').click();
  await expect(page.getByRole('menuitem', { name: 'Zu Zeile springen' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Zeilenumbruch' }).click();
  await expect(page.locator('.cm-content')).toHaveClass(/cm-lineWrapping/);
});

test('on wider screens all controls stay above the log', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  await expect(page.locator('#text_filter')).toBeVisible();
  await expect(page.locator('.log-filter-row .fa-fast-backward')).toBeVisible();
  await expect(page.locator('.log-toolbar #reloadLogButton')).toBeVisible();
  await expect(page.locator('.log-paging-bar')).toHaveCount(0);
});

test('the log is no input field, but can be searched and copied by keyboard', async ({ page }) => {
  await open(page);
  const log = page.locator('.cm-content');
  await expect(log).toHaveAttribute('contenteditable', 'false');
  await page.setViewportSize({ width: 1300, height: 800 });
  await log.click();
  await expect(log).toBeFocused();
  await page.keyboard.press('ControlOrMeta+f');
  await expect(page.locator('.cm-search')).toBeVisible();
});
