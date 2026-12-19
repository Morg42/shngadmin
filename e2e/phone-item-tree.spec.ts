import { expect, test } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Rows of the item tree are further apart on phones; virtual scrolling places them by the same height. */

const PHONE = { width: 390, height: 660 };

test('rows of the item tree are 25 px apart, with a gap that does not react', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await mockApi(page);
  await page.goto('/items');
  const rows = page.locator('.item-tree .p-tree-node-content');
  await expect(rows).toHaveCount(4);
  const boxes = await rows.evaluateAll((all) =>
    all.map((row) => row.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })),
  );
  for (const [i, { top, bottom }] of boxes.entries()) {
    expect(bottom - top).toBeCloseTo(20, 1);
    if (i > 0) expect(top - boxes[i - 1].bottom).toBeCloseTo(5, 1);
  }

  const details = page.locator('.detail-pane-open');
  await page.mouse.click(100, boxes[0].bottom + 2.5);
  await page.waitForTimeout(300);
  await expect(details).toHaveCount(0);
  await page.mouse.click(100, (boxes[0].top + boxes[0].bottom) / 2);
  await expect(details).toBeVisible();
});
