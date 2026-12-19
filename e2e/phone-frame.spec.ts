import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/**
 * Frame of the pages on phones: one header row with the title, all navigation
 * in the drawer. Tabs are drawer entries there; everywhere they are part of
 * the URL.
 */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };
const BAR_HEIGHT = 55;

const title = (page: Page) => page.locator('.navbar-title');
const packages = (page: Page) => page.locator('.shngpypi, app-record-list');

/** Opens a page against the mocked API in the given viewport. */
async function open(page: Page, path: string, viewport: typeof PHONE): Promise<void> {
  await page.setViewportSize(viewport);
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/** Opens the drawer and follows an entry of one of its sections. */
async function followMenu(page: Page, section: string, entry: string): Promise<void> {
  await page.locator('.hamburger').click();
  await expect(page.locator('.drawer')).toHaveClass(/drawer-open/);
  const group = page.locator('.drawer-section').filter({
    has: page.getByRole('button', { name: section }),
  });
  if (!(await group.evaluate((e) => e.classList.contains('open')))) {
    await group.getByRole('button').click();
  }
  await group.getByRole('link', { name: entry, exact: true }).click();
}

test('tabs are drawer entries on phones, with the title in the bar', async ({ page }) => {
  await open(page, '/system/systemproperties', PHONE);
  await expect(title(page)).toHaveText('Systemeigenschaften');
  await expect(page.getByRole('tablist')).toBeHidden();

  await followMenu(page, 'System', 'PyPI Check');
  await expect(page).toHaveURL(/\/system\/systemproperties\?tab=pypi$/);
  await expect(title(page)).toHaveText('PyPI Check');
  await expect(packages(page)).toBeVisible();

  await page.reload();
  await expect(title(page)).toHaveText('PyPI Check');
  await expect(packages(page)).toBeVisible();

  await page.goBack();
  await expect(title(page)).toHaveText('Systemeigenschaften');
  await expect(packages(page)).toBeHidden();
});

test('a tab chosen on desktop is part of the URL', async ({ page }) => {
  await open(page, '/system/systemproperties', DESKTOP);
  await page.getByRole('tab', { name: 'PyPI Check' }).click();
  await expect(page).toHaveURL(/\?tab=pypi$/);
  await page.reload();
  await expect(packages(page)).toBeVisible();
  await page.getByRole('tab', { name: 'Systemeigenschaften' }).click();
  await expect(page).toHaveURL(/\/system\/systemproperties$/);
});

for (const [path, name] of [
  ['/dashboard', 'Übersicht'],
  ['/items', 'Item Baum'],
  ['/items?tab=monitored', 'Überwachte Items'],
  ['/system/config?tab=mqtt', 'MQTT Modul'],
  ['/services?tab=yaml', 'YAML Syntax Prüfer'],
  ['/schedulers?tab=triggers', 'Trigger'],
  ['/schedulers/threads', 'Threads'],
  ['/logics/list?tab=system', 'Systemlogiken'],
  ['/logs/logger-list?tab=plugins', 'Plugin Logger'],
  ['/logs/display', 'Logs Anzeigen'],
  ['/scenes/list', 'Szenen Liste'],
]) {
  test(`${path} has one header row on phones: "${name}"`, async ({ page }) => {
    await open(page, path, PHONE);
    await expect(title(page)).toHaveText(name);
    await expect(page.locator('.shng-page-header')).toBeHidden();
    const content = page.locator('.shngbody, .shngbody2').first();
    expect((await content.boundingBox())!.y).toBeLessThanOrEqual(BAR_HEIGHT + 5);
  });
}

test('item details use the header row for the arrow and their actions', async ({ page }) => {
  await open(page, '/items?select=test.string', PHONE);
  for (const button of [
    page.getByRole('button', { name: 'Zurück', exact: true }),
    page.locator('.detail-header').getByRole('button', { name: 'Weitere Aktionen' }),
    page.locator('.hamburger'),
  ]) {
    const box = (await button.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(BAR_HEIGHT + 1);
    await button.click({ trial: true });
  }

  const covered = page.locator('#btn-tree-more');
  await covered.focus();
  await expect(covered, 'the covered toolbar takes no focus').not.toBeFocused();
});

test('the arrow leads from a logic back to the list', async ({ page }) => {
  await open(page, '/logics/list', PHONE);
  await page.goto('/logics/edit/WindLogic');
  await expect(title(page)).toHaveText('WindLogic');
  await page.getByRole('button', { name: 'Zurück', exact: true }).click();
  await expect(page).toHaveURL(/\/logics\/list$/);
});

test('the search of the tree is a row of its own, rare actions are in a menu with text', async ({
  page,
}) => {
  await open(page, '/items', PHONE);
  const search = (await page.locator('.items-toolbar input').first().boundingBox())!;
  expect(search.width).toBeGreaterThan(PHONE.width * 0.9);

  await page.locator('#btn-tree-more').click();
  await page.getByRole('menuitem', { name: 'Alle aufklappen' }).click();
  await expect(page.locator('.p-tree-node-content', { hasText: 'test.string' })).toBeVisible();
  await page.locator('#btn-tree-more').click();
  await page.getByRole('menuitem', { name: 'Neue Items von Platte übernehmen' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

for (const [url, entry] of [
  ['/logs/display', 'Logs Anzeigen'],
  ['/schedulers/threads', 'Threads'],
] as const) {
  test(`the drawer opens at the current page: ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 420 });
    await mockApi(page);
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    for (let i = 0; i < 2; i++) {
      await page.locator('.hamburger').click();
      const current = page.locator('.drawer').getByRole('link', { name: entry, exact: true });
      await expect(current).toHaveClass(/active/);
      await expect(current).toBeInViewport({ ratio: 1 });
      await page.locator('.drawer').evaluate((drawer) => drawer.scrollTo(0, 0));
      await page.locator('.drawer-backdrop').click({ position: { x: 10, y: 200 } });
      await expect(page.locator('.drawer')).not.toHaveClass(/drawer-open/);
    }
  });
}
