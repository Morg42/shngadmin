import { expect, test } from '@playwright/test';
import { mockApi } from './support/mock-api';

test('"expand all" and "collapse all" show at once', async ({ page }) => {
  await mockApi(page);
  await page.goto('/items');
  const nodes = page.locator('.p-tree-node-content');
  await expect(nodes).toHaveCount(4);

  await page.locator('#btn-expand-all').click();
  await expect(nodes.filter({ hasText: 'test.string' })).toBeVisible();

  await page.locator('#btn-collapse-all').click();
  await expect(nodes).toHaveCount(4);
});
