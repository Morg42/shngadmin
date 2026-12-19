import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LoggersApiResponse } from '../src/app/common/models/loggers-info';
import { mockApi } from './support/mock-api';

const LOGGERS = join(__dirname, '../src/testing/fixtures/api/loggers/default.json');

/** Tables as lists on phones: one line per record, a tap shows everything else. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

const record = (page: Page, name: string) =>
  page.locator('p-tabpanel:not([hidden]) .record, app-threads .record, app-plugins .record', {
    has: page.locator('.record-name', { hasText: new RegExp(`^\\s*${name}\\s*$`) }),
  });
const fields = (page: Page) => page.locator('.detail-pane-open .record-details');

/** Opens a page against the mocked API and waits until its content is rendered. */
async function open(page: Page, path: string): Promise<void> {
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

test('schedulers show the next execution, details have the rest', async ({ page }) => {
  await open(page, '/schedulers?tab=logics');
  await expect(record(page, 'a_testlogic2a')).toContainText('2018-07-29 01:49:00');
  await record(page, 'a_testlogic2a').click();
  await expect(fields(page)).toContainText('Crontab');
  await expect(fields(page)).toContainText('* * * *');
  await page.goBack();
  await expect(record(page, 'a_testlogic2a')).toBeInViewport();
});

test('an empty list says so', async ({ page }) => {
  await open(page, '/schedulers?tab=triggers');
  await expect(page.locator('p-tabpanel:not([hidden])')).toContainText('Keine Daten');
});

test('threads: a running logic can be inspected and cancelled from its page', async ({ page }) => {
  await open(page, '/schedulers/threads');
  await expect(record(page, 'logics.slow')).toContainText('3 min 7 s');
  await record(page, 'logics.slow').click();
  await expect(fields(page)).toContainText('18237');
  await expect(fields(page).getByRole('button', { name: 'Stack' })).toBeVisible();
  await fields(page).getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.getByRole('dialog')).toContainText('Logik logics.slow abbrechen?');
});

test('threads: reload is in the header row', async ({ page }) => {
  await open(page, '/schedulers/threads');
  const reload = page.locator('.navbar').getByRole('button', { name: 'Aktualisieren' });
  const request = page.waitForRequest(/\/api\/threads\//);
  await reload.click();
  await request;

  await page.setViewportSize(DESKTOP);
  await expect(
    page.locator('app-threads').getByRole('button', { name: 'Aktualisieren' }),
  ).toBeVisible();
  await expect(reload).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(reload).toBeVisible();
  await page.goto('/dashboard');
  await expect(reload).toHaveCount(0);
});

test('plugins: state, parameters and links on the page of a plugin', async ({ page }) => {
  await open(page, '/plugins');
  await expect(record(page, 'Fritzbox_wz')).toContainText('1.5.4');
  await expect(record(page, 'Fritzbox_wz')).toContainText('avm');
  await record(page, 'Fritzbox_wz').click();
  await expect(fields(page)).toContainText('username');
  await expect(fields(page)).toContainText('avm_data_type');
  await expect(fields(page).getByRole('link', { name: 'Webinterface öffnen' })).toBeVisible();
  await expect(fields(page).getByRole('link', { name: 'Support Thread aufrufen' })).toHaveAttribute(
    'href',
    /supportforen/,
  );
});

test('plugins: a stopped plugin can be started from its page', async ({ page }) => {
  await open(page, '/plugins');
  await record(page, 'smartvisu').click();
  const request = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('smartvisu'));
  await fields(page).getByRole('button', { name: 'Plugin starten' }).click();
  await request;
});

test('loggers: level is set on the page of the logger and shown in the list', async ({ page }) => {
  await open(page, '/logs/logger-list');
  let level = 'INFO';
  await page.route(/\/api\/loggers\//, async (route) => {
    if (route.request().method() === 'PUT') {
      level = new URL(route.request().url()).searchParams.get('level')!;
      return route.fulfill({ json: { result: 'ok' } });
    }
    const body = JSON.parse(readFileSync(LOGGERS, 'utf8')) as LoggersApiResponse;
    body.loggers['logics.mysunmoon'].active.level = level;
    return route.fulfill({ json: body });
  });
  await page.reload();
  await expect(record(page, 'logics.mysunmoon')).toContainText('INFO');
  await record(page, 'logics.mysunmoon').click();
  await expect(fields(page).getByRole('button', { name: 'Handler bearbeiten' })).toBeVisible();
  await fields(page).getByRole('combobox').click();
  await page.getByRole('option', { name: 'ERROR' }).click();
  await page.goBack();
  await expect(record(page, 'logics.mysunmoon')).toContainText('ERROR');
});

test('loggers: a new one is created from the header row, not for custom loggers', async ({
  page,
}) => {
  await open(page, '/logs/logger-list?tab=plugins');
  const add = page.locator('.navbar').getByRole('button', { name: 'weiterer Logger' });
  await add.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goto('/logs/logger-list?tab=custom');
  await expect(record(page, 'knx_busmonitor')).toBeVisible();
  await expect(add).toHaveCount(0);
});

test('services: every action is below the name and status of its service', async ({ page }) => {
  await open(page, '/services');
  const row = page.locator('.services-table tbody tr', { has: page.locator('#stop_shng') });
  const name = (await row.getByText('SmartHomeNG', { exact: true }).boundingBox())!;
  const stop = (await row.locator('#stop_shng').boundingBox())!;
  expect(stop.y).toBeGreaterThanOrEqual(name.y + name.height);
  expect(stop.y - (name.y + name.height)).toBeLessThan(80);
  await expect(row.getByRole('button', { name: 'Core neu starten' })).toBeVisible();

  const outside = await page
    .locator('.services-table :is(button, .p-select, td)')
    .evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > innerWidth).length);
  expect(outside).toBe(0);
});

test('services: orphaned cache files fit on the screen', async ({ page }) => {
  await open(page, '/services?tab=cache');
  const row = page.locator('.cache-table tbody tr').first();
  await expect(row).toBeVisible();
  for (const part of await row.locator('td:visible').all()) {
    const box = (await part.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  }
});

test('monitored items show their value; a page has the rest, and stops monitoring', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('shng.items.monitored', JSON.stringify(['test.number', 'test.string']));
    }
  });
  await open(page, '/items?tab=monitored');
  const rows = page.locator('.monitored-container .record');
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText('test.string');
  await expect(rows.last().locator('.record-value')).toHaveText('fixture value');

  await rows.last().click();
  await expect(fields(page)).toContainText('Update durch');
  await fields(page).getByRole('button', { name: 'Item Informationen' }).click();
  await expect(page.locator('.detail-pane-open')).toContainText('Item Pfad');
  await expect(page.locator('.detail-pane-open')).toContainText('test.string');

  await page.goto('/items?tab=monitored');
  await rows.last().click();
  await fields(page).getByRole('button', { name: 'Nicht mehr überwachen' }).click();
  await expect(rows).toHaveCount(1);
});

test('services: helper programs show their state below each other', async ({ page }) => {
  await open(page, '/services');
  const rows = page.locator('.services-table tr.helper-service');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Erreichbar unter mqtt-broker.home.example.org:1883');
  await expect(rows.nth(2)).toContainText('Nicht aktiv');

  const outside = await rows
    .locator('td')
    .evaluateAll((all) => all.filter((e) => e.getBoundingClientRect().right > innerWidth).length);
  expect(outside).toBe(0);
});

test('services: an empty list of helper programs is explained, a failed one is reported', async ({
  page,
}) => {
  await open(page, '/services');
  const note = page.locator('.helper-services-note');
  await expect(page.locator('tr.helper-service')).toHaveCount(3);
  await expect(note).toHaveCount(0);

  await page.route('**/api/server/services', (route) => route.fulfill({ json: { services: [] } }));
  await page.reload();
  await expect(note).toContainText('Hier erscheinen Hilfsprogramme');
  await expect(note.getByRole('link', { name: 'Hilfe' })).toHaveAttribute('href', /dienste\.html$/);

  await page.route('**/api/server/services', (route) => route.fulfill({ status: 404, json: {} }));
  await page.reload();
  await expect(note).toContainText('konnte nicht gelesen werden');
});

for (const width of [390, 1300]) {
  test(`services: the note is as high as a program row at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, '/services');
    const height = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((row) => row.getBoundingClientRect().height);
    await expect(page.locator('tr.helper-service')).toHaveCount(3);
    const program = await height('tr.helper-service');

    await page.route('**/api/server/services', (route) => route.fulfill({ status: 404, json: {} }));
    await page.reload();
    await expect(page.locator('.helper-services-note')).toBeVisible();
    expect(await height('.helper-services-note')).toBeGreaterThanOrEqual(program - 1);
  });
}
