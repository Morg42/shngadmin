import { expect, test } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** On phones the actions of a page are in the title row: add, then the menu with the rest. */

test.use({ viewport: { width: 390, height: 660 }, isMobile: true, hasTouch: true });

const PAGES: { path: string; add: string; more?: string }[] = [
  { path: '/items', add: 'Neues Item', more: 'Neue Items von Platte übernehmen' },
  { path: '/items/config', add: 'Neue Datei', more: 'Neue Items von Platte übernehmen' },
  { path: '/items/struct_config', add: 'Neue Datei' },
  { path: '/scenes/config', add: 'Neue Szene', more: 'Szenen neu laden' },
  { path: '/services/functions', add: 'Neue Bibliothek', more: 'Alle erneut laden' },
  { path: '/logics/list', add: 'Neue Logik', more: 'Gruppiert' },
];

for (const { path, add, more } of PAGES) {
  test(`${path}: actions are in the title row`, async ({ page }) => {
    await mockApi(page);
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const header = page.locator('.navbar-actions');
    await expect(page.locator('.fa-ellipsis-v:visible')).toHaveCount(more ? 1 : 0);
    if (more) {
      await header.getByRole('button', { name: 'Weitere Aktionen' }).click();
      await expect(page.getByRole('menuitem', { name: more })).toBeVisible();
      await page.keyboard.press('Escape');
    }
    await header.getByRole('button', { name: add }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}

test('/items: the monitored items have no actions of the tree', async ({ page }) => {
  await mockApi(page);
  await page.goto('/items?tab=monitored');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.navbar-actions').getByRole('button')).toHaveCount(0);
});
