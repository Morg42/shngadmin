import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Structs: a list by origin, and the tree of the chosen one beside it, on phones as its own page. */

const PHONE = { width: 390, height: 660 };
const DESKTOP = { width: 1300, height: 800 };

async function open(page: Page, viewport: typeof PHONE): Promise<void> {
  await page.setViewportSize(viewport);
  await mockApi(page);
  await page.goto('/items/structs');
  await page.waitForLoadState('networkidle');
}

const struct = (page: Page, name: string) => page.locator('.record', { hasText: name });
const details = (page: Page) => page.locator('.detail-pane');

test('on phones a struct opens as a page, back returns to the list', async ({ page }) => {
  await open(page, PHONE);
  await struct(page, 'darksky.weather').click();
  await expect(details(page).locator('.detail-header')).toContainText('darksky.weather');
  await expect(details(page)).toContainText('latitude');
  await page.goBack();
  await expect(struct(page, 'darksky.weather')).toBeInViewport();
  await expect(details(page)).toBeHidden();
});

test('on wider screens list and struct are side by side', async ({ page }) => {
  await open(page, DESKTOP);
  await struct(page, 'darksky.weather').click();
  await expect(details(page)).toContainText('latitude');
  await expect(struct(page, 'darksky.weather')).toBeInViewport();
  await expect(struct(page, 'darksky.weather')).toHaveAttribute('aria-current', 'true');
  await struct(page, 'stateengine.general').click();
  await expect(details(page)).not.toContainText('latitude');
});

test('the tree of a struct can be expanded and collapsed as a whole', async ({ page }) => {
  await open(page, PHONE);
  await struct(page, 'darksky.weather').click();
  await expect(details(page)).not.toContainText('ds_matchstring');
  await details(page).getByRole('button', { name: 'Alle aufklappen' }).click();
  await expect(details(page)).toContainText('ds_matchstring: latitude');
  await details(page).getByRole('button', { name: 'Alle zuklappen' }).click();
  await expect(details(page)).not.toContainText('ds_matchstring');
});

test('the filter finds structs by name and title', async ({ page }) => {
  await open(page, PHONE);
  const filter = page.getByPlaceholder('Filter');
  await filter.fill('STATE_LOCK');
  await expect(page.locator('.record')).toHaveCount(1);
  await filter.fill('weather report');
  await expect(page.locator('.record')).toHaveText(/darksky\.weather/);
});

test('a tap anywhere on a row of the struct opens and closes it', async ({ page }) => {
  await open(page, PHONE);
  await struct(page, 'darksky.weather').click();
  const row = details(page).locator('.p-tree-node-content', { hasText: /^\s*latitude\s*$/ });
  const box = (await row.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThan(PHONE.width * 0.9);

  const child = details(page).getByText('ds_matchstring: latitude');
  for (const x of [box.width / 2, 20, box.width - 12]) {
    await row.click({ position: { x, y: 22 } });
    await expect(child).toBeVisible();
    await row.click({ position: { x, y: 22 } });
    await expect(child).toBeHidden();
  }
});
