import { expect, test } from '@playwright/test';
import { open, PAGES } from './support/pages';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

test('tabbing to a toggle shows its focus ring', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/items');
  const toggle = page.locator('#tree-sort-alphabetical');
  await page.locator('#btn-new-item').focus();
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  expect(await toggle.evaluate((input) => input.matches(':focus-visible'))).toBe(true);
});

/** Opening a page focuses no control; a focus ring shows only where the user went. */
for (const { name, width, height } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } });

    for (const path of PAGES) {
      test(`${path} opens with the focus on no control`, async ({ page }) => {
        await open(page, path);
        const focused = await page.evaluate(() => {
          const element = document.activeElement;
          return element && element !== document.body ? element.outerHTML.slice(0, 300) : null;
        });
        expect(focused).toBeNull();
      });
    }
  });
}
