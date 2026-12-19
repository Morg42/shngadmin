import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/**
 * Toolbar buttons (`.shng-toolbar`) show only their icon on phones. The label
 * stays the accessible name, and buttons outside of toolbars keep it visible.
 */

const PHONE = { width: 412, height: 839 };
const DESKTOP = { width: 1300, height: 800 };

/** Opens a page against the mocked API in the given viewport. */
async function open(page: Page, path: string, viewport: typeof PHONE): Promise<void> {
  await page.setViewportSize(viewport);
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/** Rendered width of a button's label; hidden labels are clipped to one pixel. */
async function labelWidth(button: Locator): Promise<number> {
  return (await button.locator('.p-button-label').boundingBox())?.width ?? 0;
}

const TOOLBAR_BUTTONS = [
  { path: '/items', name: 'Neues Item' },
  { path: '/items?select=test.string', name: 'Aktualisieren' },
  { path: '/logics/groups', name: 'Neue Gruppe' },
  { path: '/logs/display', name: 'Log aktualisieren' },
  { path: '/logs/logging-configuration', name: 'Sichern' },
  { path: '/schedulers/threads', name: 'Aktualisieren' },
];

for (const { path, name } of TOOLBAR_BUTTONS) {
  test(`${path}: "${name}" is an icon on phones and labelled on desktops`, async ({ page }) => {
    await open(page, path, PHONE);
    const button = page.getByRole('button', { name, exact: true }).first();
    await expect(button).toBeVisible();
    expect(await labelWidth(button)).toBeLessThanOrEqual(1);
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeLessThan(60);
    expect(box.height).toBeGreaterThanOrEqual(44);
    const glyph = await button
      .locator('.p-button-icon')
      .evaluate((icon) => getComputedStyle(icon, '::before').content);
    expect(glyph, 'icon exists in the icon font').not.toBe('none');

    await page.setViewportSize(DESKTOP);
    await expect.poll(() => labelWidth(button)).toBeGreaterThan(20);
  });
}

test('dialog buttons keep their labels', async ({ page }) => {
  await open(page, '/items', PHONE);
  await page.locator('#btn-new-item').click();
  expect(await labelWidth(page.getByRole('button', { name: 'Erstellen' }))).toBeGreaterThan(20);
});
