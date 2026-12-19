import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Forms on phones: a page of its own, with the arrow and the main button in the header row. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };
const BAR_HEIGHT = 55;

const dialog = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) =>
  dialog(page).getByRole('button', { name, exact: true });

async function open(page: Page, path: string, viewport = PHONE): Promise<void> {
  await page.setViewportSize(viewport);
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

async function openItemForm(page: Page, viewport = PHONE): Promise<void> {
  await open(page, '/items?select=test.string', viewport);
  await page.locator('#btn-item-more-actions').click();
  await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
  await expect(dialog(page).getByText('test.string')).toBeVisible();
}

/** Puts a fake in place of the visual viewport, which only a real on-screen keyboard changes. */
async function fakeKeyboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    class FakeViewport extends EventTarget {
      scale = 1;
      offsetTop = 0;
      keyboard = 0;
      get height(): number {
        return document.documentElement.clientHeight - this.keyboard;
      }
    }
    Object.defineProperty(window, 'visualViewport', { value: new FakeViewport() });
  });
}

async function showKeyboard(page: Page, height: number, offsetTop: number): Promise<void> {
  await page.evaluate(
    ([keyboard, top]) => {
      Object.assign(window.visualViewport!, { keyboard, offsetTop: top });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    },
    [height, offsetTop],
  );
}

/** Polls, since dialogs grow to their size in an animation. */
async function expectInHeaderRow(element: Locator): Promise<void> {
  await expect(async () => {
    const box = (await element.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(BAR_HEIGHT + 2);
  }).toPass({ timeout: 3000 });
}

test('the form of an item has save next to the title and no cancel', async ({ page }) => {
  await openItemForm(page);
  await expectInHeaderRow(button(page, 'Sichern'));
  await expect(button(page, 'Abbrechen')).toBeHidden();

  const request = page.waitForRequest((r) => r.method() === 'PATCH');
  await button(page, 'Sichern').click();
  await request;
});

test('on wider screens the form keeps both buttons at its bottom', async ({ page }) => {
  await openItemForm(page, DESKTOP);
  await expect(button(page, 'Abbrechen')).toBeVisible();
  expect((await button(page, 'Sichern').boundingBox())!.y).toBeGreaterThan(400);
});

test('the header row stays in sight while the keyboard is open', async ({ page }) => {
  await fakeKeyboard(page);
  await openItemForm(page);
  await expect.poll(async () => (await dialog(page).boundingBox())!.height).toBe(PHONE.height);
  await showKeyboard(page, 300, 80);
  const form = (await dialog(page).boundingBox())!;
  expect(form.y).toBeCloseTo(80, 0);
  expect(form.height).toBeCloseTo(PHONE.height - 300, 0);
  await expect(button(page, 'Sichern')).toBeVisible();

  await showKeyboard(page, 0, 0);
  await expect.poll(async () => (await dialog(page).boundingBox())!.height).toBe(PHONE.height);
});

test('the keyboard hides neither the focused field nor shows the page behind', async ({ page }) => {
  await fakeKeyboard(page);
  await openItemForm(page);
  await expect.poll(async () => (await dialog(page).boundingBox())!.height).toBe(PHONE.height);
  const lastField = dialog(page).locator('input').last();
  await lastField.focus();
  const visibleHeight = 250;
  await showKeyboard(page, PHONE.height - visibleHeight, 0);

  const field = (await lastField.boundingBox())!;
  expect(field.y).toBeGreaterThan(BAR_HEIGHT - 2);
  expect(field.y + field.height).toBeLessThanOrEqual(visibleHeight);
  const below = await page.screenshot({
    clip: { x: 0, y: visibleHeight + 5, width: PHONE.width, height: 150 },
  });
  const colours = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return new Set(new Uint32Array(data.buffer)).size;
  }, below.toString('base64'));
  expect(colours, 'one plain colour below the form').toBe(1);
});

test('suggestions for an attribute open above the keyboard', async ({ page }) => {
  await fakeKeyboard(page);
  await openItemForm(page);
  await expect.poll(async () => (await dialog(page).boundingBox())!.height).toBe(PHONE.height);
  await expect(dialog(page).locator('.p-select-label'), 'initial focus').toBeFocused();
  const visibleHeight = 340;
  const expectSuggestionsInSight = async (field: Locator) => {
    await field.pressSequentially('e');
    const list = page.locator('.p-autocomplete-overlay');
    await expect(list.getByRole('option').first()).toBeVisible();
    await expect(async () => {
      const box = (await list.boundingBox())!;
      expect(box.y).toBeGreaterThan(BAR_HEIGHT);
      expect(box.y + box.height).toBeLessThanOrEqual(visibleHeight);
    }).toPass({ timeout: 2000 });
  };

  const names = dialog(page).locator('p-autocomplete input');
  await names.last().focus();
  await names.last().fill('');
  await showKeyboard(page, PHONE.height - visibleHeight, 0);
  await expectSuggestionsInSight(names.last());

  await page.getByRole('option').first().click();
  await page.getByRole('button', { name: 'Attribut hinzufügen' }).click();
  await names.last().focus();
  await expectSuggestionsInSight(names.last());
});

/** Opens the form of a plugin section from the list of plugins. */
async function openPluginForm(page: Page, name: string): Promise<void> {
  await open(page, '/plugins/config');
  await page.locator('.record', { hasText: name }).first().click();
  await page.locator('.record-details').getByRole('button', { name: 'Bearbeiten' }).click();
  await expect(dialog(page)).toContainText(name);
}

test('plugin parameters use the full width and are saved from the header row', async ({ page }) => {
  await openPluginForm(page, 'cli');
  await expectInHeaderRow(button(page, 'Sichern'));
  await expect(button(page, 'Abbrechen')).toBeHidden();
  const row = dialog(page).locator('.shng-parameters tbody tr', { hasText: 'port' }).first();
  const field = (await row.locator('input').boundingBox())!;
  expect(field.width).toBeGreaterThan(320);
  const request = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('cli'));
  await button(page, 'Sichern').click();
  await request;
});

test('going back from changed plugin parameters keeps them as a draft', async ({ page }) => {
  await openPluginForm(page, 'cli');
  const port = dialog(page)
    .locator('.shng-parameters tbody tr', { hasText: 'port' })
    .first()
    .locator('input');
  await port.fill('4711');
  await page.goBack();
  await expect(dialog(page)).toBeHidden();
  await page.locator('.draft-notice').getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(port).toHaveValue('4711');

  await page.goBack();
  await page.locator('.record-details').getByRole('button', { name: 'Bearbeiten' }).click();
  await expect(port, 'a new start has the saved value').toHaveValue('2323');
});

test('system settings are saved from the header row', async ({ page }) => {
  await open(page, '/system/config?tab=mqtt');
  const save = page.locator('.navbar').getByRole('button', { name: 'Sichern' });
  await expectInHeaderRow(save);
  await expect(save).toBeDisabled();
  await expect(page.locator('.body-footer')).toBeHidden();
  const field = page.locator('.p-tabpanel:not([hidden]) .shng-parameters input[type=text]').first();
  expect((await field.boundingBox())!.width).toBeGreaterThan(320);
  await field.fill('changed');
  await expect(save).toBeEnabled();
});

test('a plugin to add is chosen on a page without columns cut off', async ({ page }) => {
  await open(page, '/plugins/config');
  await page.locator('.navbar').getByRole('button', { name: 'Plugin hinzufügen' }).click();
  await expect(button(page, 'Zurück')).toBeVisible();
  await expect(dialog(page).locator('tbody tr').first()).toBeVisible();
  const overflow = () =>
    dialog(page)
      .locator('.p-dialog-content')
      .evaluate((e) => e.scrollWidth - e.clientWidth);
  await expect.poll(overflow).toBeLessThanOrEqual(0);
});
