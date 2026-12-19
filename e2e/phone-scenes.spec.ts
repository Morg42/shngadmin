import { expect, test } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Scenes on phones: a list, and a page per scene with the items of every state. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

test('a scene opens a page with its states', async ({ page }) => {
  await mockApi(page);
  await page.goto('/scenes/list');
  const row = page.locator('.record').first();
  await expect(row).toContainText('wohnung.buero.szenen_knx');
  await expect(row).toContainText('Beleuchtungsszenen Büro');
  await row.click();
  const details = page.locator('.detail-pane-open .record-details');
  await expect(details.locator('h2').first()).toHaveText('0: Aus');
  await expect(details).toContainText('334 (default: 345)');
  expect(await details.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
});

test('wider screens keep the accordion', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mockApi(page);
  await page.goto('/scenes/list');
  await expect(page.locator('p-accordion-panel').first()).toBeVisible();
  await expect(page.locator('.record')).toHaveCount(0);
});
