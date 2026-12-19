import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Logic editor on phones: the code gets the screen, actions are in the header row and its menu. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

async function open(page: Page): Promise<void> {
  await mockApi(page);
  await page.goto('/logics/edit/WindLogic');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.cm-content:visible').first()).toBeVisible();
}

const headerButton = (page: Page, name: string) =>
  page.locator('.navbar').getByRole('button', { name, exact: true });

test('the code gets most of the screen', async ({ page }) => {
  await open(page);
  const code = (await page.locator('.cm-editor:visible').first().boundingBox())!;
  expect(code.height).toBeGreaterThan(PHONE.height * 0.7);
  expect(code.y + code.height).toBeLessThanOrEqual(PHONE.height);
});

test('a changed logic is saved and loaded from the header row', async ({ page }) => {
  await open(page);
  const save = headerButton(page, 'Sichern & Laden');
  await expect(save).toBeDisabled();
  await page.locator('.cm-content:visible').first().click();
  await page.keyboard.type('# changed');
  await expect(save).toBeEnabled();
});

test('all other actions are in a menu with text', async ({ page }) => {
  await open(page);
  await headerButton(page, 'Weitere Aktionen').click();
  for (const name of [
    'Sichern',
    'Verwerfen',
    'Neu Laden',
    'Auslösen',
    'Logik umbenennen',
    'Hilfe',
  ]) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('menuitem', { name: 'Verwerfen' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await page.getByRole('menuitem', { name: 'Logik umbenennen' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

async function openParameters(page: Page): Promise<void> {
  await open(page);
  await page.getByRole('tab', { name: 'Parameter' }).click();
}
const parameters = (page: Page) => page.locator('.tab-content-parameter');
const parameterPage = (page: Page) => page.locator('.detail-pane-open');

test('the state is on top, then sections; inputs use the full width', async ({ page }) => {
  await openParameters(page);
  const content = parameters(page);
  await expect(content.locator('dl dd').first()).toContainText('Aktiv');
  await expect(content.locator('h2')).toHaveText([
    'Auslöser',
    'Allgemein',
    'Plugin spezifische Parameter',
  ]);
  for (const name of ['cycle', 'crontab', 'description', 'runtime_warn', 'runtime_cancel']) {
    const input = page.locator(`input[name=${name}]`);
    await input.scrollIntoViewIfNeeded();
    expect((await input.boundingBox())!.width).toBeGreaterThan(320);
  }
  expect(await content.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.locator('input[name=crontab]').fill('1 2 * * *');
  await expect(headerButton(page, 'Sichern & Laden')).toBeEnabled();
});

test('a plugin parameter is set on a page of its own and saved there', async ({ page }) => {
  await openParameters(page);
  const records = parameters(page).locator('.record');
  await records.filter({ hasText: 'olog_txt' }).click();
  const input = parameterPage(page).locator('app-dynamic-field input');
  await expect(input).not.toHaveAttribute('placeholder', 'undefined');
  expect((await input.boundingBox())!.width).toBeGreaterThan(320);
  await expect(parameterPage(page)).toContainText('geloggt werden soll');
  await input.fill('hello');
  await expect(parameterPage(page).getByRole('button', { name: 'Sichern & Laden' })).toBeEnabled();
  await parameterPage(page).getByRole('button', { name: 'Zurück' }).click();
  await expect(records.first()).toContainText('olog_txt');
  await expect(records.first()).toContainText('hello');
  await expect(headerButton(page, 'Sichern & Laden')).toBeEnabled();
});

test('a watch item can be removed; the input for another one uses the full width', async ({
  page,
}) => {
  await openParameters(page);
  const watched = parameters(page).getByRole('button', { name: 'knx.weather.wind' });
  await watched.click();
  await expect(watched).toHaveCount(0);
  await expect(headerButton(page, 'Sichern & Laden')).toBeEnabled();
  const input = (await parameters(page).locator('.watch-item-input').boundingBox())!;
  expect(input.width).toBeGreaterThan(320);
});

test('on wider screens both tabs have the toolbar', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  const toolbar = page
    .locator('.p-tabpanel:not([hidden]) .shng-toolbar, p-tabpanel:not([hidden]) .shng-toolbar')
    .first();
  await expect(toolbar.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
  await page.getByRole('tab', { name: 'Parameter' }).click();
  await expect(toolbar.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
  await expect(page.locator('.shng-parameters app-dynamic-field').first()).toBeVisible();
  await expect(page.locator('input[name=crontab]')).toBeVisible();
});
