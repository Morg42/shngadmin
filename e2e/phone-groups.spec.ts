import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Logic groups on phones: a list, and a page per group with its members. */

test.use({ viewport: { width: 390, height: 660 }, isMobile: true, hasTouch: true });

const page$ = (page: Page) => page.locator('.detail-pane-open');
const members = (page: Page) => page$(page).locator('.member-choice');
const save = (page: Page) => page$(page).getByRole('button', { name: 'Sichern' });

async function openFirstGroup(page: Page): Promise<string> {
  await mockApi(page);
  await page.goto('/logics/groups');
  await page.waitForLoadState('networkidle');
  const name = (await page.locator('.record-name').first().innerText()).trim();
  await page.locator('.record').first().click();
  await expect(page$(page).locator('.detail-header')).toContainText(name);
  return name;
}

test('members are ticked and come first, and can be changed and saved', async ({ page }) => {
  const name = await openFirstGroup(page);
  const ticked = await members(page)
    .locator('input')
    .evaluateAll((boxes) => boxes.map((box) => (box as HTMLInputElement).checked));
  expect(ticked).toContain(true);
  expect(ticked.lastIndexOf(true)).toBeLessThan(
    ticked.includes(false) ? ticked.indexOf(false) : 1e9,
  );
  await expect(save(page)).toBeDisabled();

  const added = members(page).nth(ticked.indexOf(false));
  const logic = (await added.locator('.picklist-name').innerText()).trim();
  await added.click();
  const request = page.waitForRequest(
    (r) => r.method() !== 'GET' && decodeURIComponent(r.url()).includes(name),
  );
  await save(page).click();
  expect((await request).postData()).toContain(logic);
  await expect(save(page)).toBeDisabled();
});

test('going back from a changed group leaves a draft, a new start has the saved values', async ({
  page,
}) => {
  await openFirstGroup(page);
  const title = page$(page).locator('input[name=title]');
  const saved = await title.inputValue();
  await title.fill('changed');
  await page.goBack();
  await page.locator('.draft-notice').getByRole('button', { name: 'Weiter bearbeiten' }).click();
  await expect(title).toHaveValue('changed');

  await page.goBack();
  await page.locator('.record').first().click();
  await expect(title).toHaveValue(saved);
});

test('a new group opens its page', async ({ page }) => {
  await mockApi(page);
  await page.goto('/logics/groups');
  await page.waitForLoadState('networkidle');
  await page.locator('.navbar').getByRole('button', { name: 'Neue Gruppe' }).click();
  await page.locator('.p-dialog input').fill('zz_new');
  await page.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page$(page).locator('.detail-header')).toContainText('zz_new');
});
