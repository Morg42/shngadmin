import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** File editors on phones: the list of files is a page, a tap opens the editor as the next one. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

async function open(page: Page, path: string): Promise<void> {
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

const files = (page: Page) => page.locator('.record');
const editor = (page: Page) => page.locator('.detail-pane-open');
const code = (page: Page) => editor(page).locator('.cm-content');

/** Types into the open file once it is loaded; until then the editor takes no input. */
async function changeText(page: Page): Promise<void> {
  await expect(code(page)).toHaveAttribute('contenteditable', 'true');
  await code(page).click();
  await page.keyboard.type('# changed');
  await expect(code(page)).toContainText('# changed');
  await expect(editor(page).getByRole('button', { name: 'Sichern' })).toBeEnabled();
}

for (const [path, extension] of [
  ['/items/config', '.yaml'],
  ['/scenes/config', '.yaml'],
  ['/services/functions', '.py'],
]) {
  test(`${path}: a file opens as a page of its own`, async ({ page }) => {
    await open(page, path);
    await expect(page.locator('.cm-editor')).toHaveCount(0);
    const file = files(page).filter({ hasText: extension }).first();
    const name = await file.locator('.record-name').innerText();
    await file.click();
    await expect(editor(page)).toContainText(name);
    const box = (await editor(page).locator('.cm-editor').boundingBox())!;
    expect(box.height).toBeGreaterThan(PHONE.height * 0.7);
    expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);

    await page.goBack();
    await expect(editor(page)).toHaveCount(0);
    await file.click();
    await expect(code(page)).toBeVisible();
  });
}

test('saving is in the header row, the rest in a menu with text', async ({ page }) => {
  await open(page, '/items/config');
  await files(page).first().click();
  const save = editor(page).getByRole('button', { name: 'Sichern' });
  await expect(save).toBeDisabled();
  await changeText(page);
  await expect(save).toBeEnabled();
  await editor(page).getByRole('button', { name: 'Weitere Aktionen' }).click();
  for (const name of ['Löschen', 'Hilfe']) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  }
  await page.getByRole('menuitem', { name: 'Verwerfen' }).click();
  await expect(code(page)).not.toContainText('# changed');
  await expect(save).toBeDisabled();
});

test('changed text is a draft after back, until it is resumed or discarded', async ({ page }) => {
  await open(page, '/items/config');
  const newFile = page.getByRole('button', { name: 'Neue Datei' });
  await files(page).first().click();
  await changeText(page);
  await page.goBack();
  await expect(newFile).toBeDisabled();
  await page.getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(code(page)).toContainText('# changed');

  await page.goBack();
  await page.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(newFile).toBeEnabled();
  await files(page).first().click();
  await expect(code(page)).toBeVisible();
  await expect(code(page)).not.toContainText('# changed');
});

test('a link to a file opens its editor', async ({ page }) => {
  await open(page, '/items/config?file=q21_02Wohnen');
  await expect(editor(page)).toContainText('q21_02Wohnen.yaml');
  await page.goBack();
  await expect(files(page).first()).toBeInViewport();
});

test('on wider screens list and editor are side by side', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page, '/items/config');
  await page.getByRole('option', { name: 'q21_02Wohnen.yaml' }).click();
  await expect(page.getByText('../items/q21_02Wohnen.yaml')).toBeVisible();
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.locator('.cm-content').click();
  await page.keyboard.type('# changed');
  await page.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page.locator('.cm-content')).not.toContainText('# changed');
});

test('the logging configuration has save and its menu in the header row', async ({ page }) => {
  await open(page, '/logs/logging-configuration');
  const header = page.locator('.navbar');
  await expect(header.getByRole('button', { name: 'Sichern' })).toBeDisabled();
  const box = (await page.locator('.cm-editor').boundingBox())!;
  expect(box.height).toBeGreaterThan(PHONE.height * 0.8);
  await page.locator('.cm-content').click();
  await page.keyboard.type('# changed');
  await expect(header.getByRole('button', { name: 'Sichern' })).toBeEnabled();
  await header.getByRole('button', { name: 'Weitere Aktionen' }).click();
  await expect(page.getByRole('menuitem', { name: 'Hilfe' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Verwerfen' }).click();
  await expect(header.getByRole('button', { name: 'Sichern' })).toBeDisabled();
});
