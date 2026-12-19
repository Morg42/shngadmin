import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** List of logics on phones: one line each, a tap opens a page with state and actions. */

test.use({ viewport: { width: 390, height: 660 }, isMobile: true, hasTouch: true });

const LOGIC = 'AutomaticGateControlLogicDay';

async function open(page: Page, path = '/logics/list'): Promise<void> {
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

const header = (page: Page) => page.locator('.navbar-actions');
const record = (page: Page, name: string) =>
  page.locator('p-tabpanel:not([hidden]) .record').filter({ hasText: name });
const detail = (page: Page) => page.locator('.detail-pane-open');

/** Resolves with the query of the next request that changes a logic. */
const nextChange = (page: Page) =>
  page
    .waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/api/logics/'))
    .then((r) => decodeURIComponent(r.url()));

test('logics are a list that fits the screen, below headings of their groups', async ({ page }) => {
  await open(page);
  await expect(page.locator('table')).toHaveCount(0);
  await expect(record(page, LOGIC)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Group 2 - / })).toBeVisible();
  const outside = await page
    .locator('.record')
    .evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > innerWidth).length);
  expect(outside).toBe(0);

  await header(page).getByRole('button', { name: 'Weitere Aktionen' }).click();
  await page.getByRole('menuitem', { name: 'Gruppiert' }).click();
  await expect(page.getByRole('heading', { name: /^Group 2 - / })).toHaveCount(0);
});

test('the filter leaves the matching logics', async ({ page }) => {
  await open(page);
  await page.getByPlaceholder('Filter').fill('gatecontrol');
  await expect(record(page, LOGIC)).toHaveCount(1);
  await expect(record(page, 'HostsList')).toHaveCount(0);
});

test('the page of a logic has its main actions as buttons, the rest in the menu', async ({
  page,
}) => {
  await open(page);
  await record(page, LOGIC).first().click();
  await expect(detail(page)).toContainText('avm.monitor.newest.event');

  let change = nextChange(page);
  await detail(page).getByRole('button', { name: 'Auslösen' }).click();
  expect(await change).toContain('trigger');
  change = nextChange(page);
  await detail(page).getByRole('button', { name: 'Deaktivieren' }).click();
  expect(await change).toContain('disable');

  const more = detail(page).getByRole('button', { name: 'Weitere Aktionen' });
  await more.click();
  for (const name of ['Neu Laden', 'Entladen', 'Umbenennen']) {
    await expect(page.getByRole('menuitem', { name })).toBeVisible();
  }
  await page.getByRole('menuitem', { name: 'Löschen' }).click();
  await expect(page.getByRole('dialog')).toContainText(LOGIC);
});

test('editing leads to the editor, and the arrow back', async ({ page }) => {
  await open(page);
  await record(page, LOGIC).first().click();
  await detail(page).getByRole('button', { name: 'Bearbeiten' }).click();
  await expect(page).toHaveURL(/\/logics\/edit\/AutomaticGateControlLogicDay/);
  await page.goBack();
  await expect(page).toHaveURL(/\/logics\/list/);
  await page.goBack();
  await expect(detail(page)).toHaveCount(0);
});

test('a logic that is not loaded can be added', async ({ page }) => {
  await open(page);
  await record(page, 'testlogik_neu2').click();
  const change = nextChange(page);
  await detail(page).getByRole('button', { name: 'Hinzufügen' }).click();
  expect(await change).toContain('load');
});

test('system logics have no actions', async ({ page }) => {
  await open(page, '/logics/list?tab=system');
  await expect(header(page).getByRole('button')).toHaveCount(0);
  await page.locator('p-tabpanel:not([hidden]) .record').first().click();
  await expect(detail(page).getByRole('button')).toHaveCount(1);
});

test('a new logic is created from the header row', async ({ page }) => {
  await open(page);
  await header(page).getByRole('button', { name: 'Neue Logik' }).click();
  await expect(page.getByRole('dialog')).toContainText('Logik erstellen');
});
