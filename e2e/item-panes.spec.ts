import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/**
 * Pane navigation of the items page. On phones the item tree, the item details
 * and the dialogs each fill the screen and the browser's back leads from one to
 * the previous; on wider screens tree and details stay side by side.
 */

const PHONE = { width: 412, height: 839 };
const DESKTOP = { width: 1300, height: 800 };

const tree = (page: Page) => page.locator('p-tabpanel:not([hidden]) .list-pane');
const details = (page: Page) => page.locator('app-item-detail');
const back = (page: Page) => page.getByRole('button', { name: 'Zurück', exact: true });

const dialog = (page: Page) => page.getByRole('dialog');
const draftNotice = (page: Page) => page.locator('.draft-notice');

/** Opens the edit dialog of the shown item from its "more actions" menu. */
async function openEditDialog(page: Page): Promise<void> {
  await page.locator('#btn-item-more-actions').click();
  await page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
  await expect(dialog(page).getByText('test.string')).toBeVisible();
}

/** Opens the items page after the dashboard, so there is a page to go back to. */
async function openItems(page: Page, viewport: typeof PHONE, query = ''): Promise<void> {
  await page.setViewportSize(viewport);
  await mockApi(page);
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  await page.goto('/items' + query);
  await expect(page.locator('.p-tree-node-content').first()).toBeVisible();
}

/** Expands the `test` branch of the tree fixture and taps the item below it. */
async function tapItem(page: Page, path: string): Promise<void> {
  const node = page.locator('.p-tree-node-content', { hasText: path });
  if (!(await node.isVisible())) {
    await page.locator('.p-tree-node-toggle-button').first().click();
  }
  await node.click();
}

test.describe('phone', () => {
  test('an item opens on its own screen and back returns to the tree', async ({ page }) => {
    await openItems(page, PHONE);
    await expect(details(page)).not.toBeInViewport();

    await tapItem(page, 'test.string');

    await expect(details(page)).toBeInViewport();
    const box = (await page.locator('p-tabpanel:not([hidden]) .detail-pane').boundingBox())!;
    expect(box.width).toBe(PHONE.width);
    expect(box.y + box.height).toBe(PHONE.height);

    await page.goBack();

    await expect(details(page)).not.toBeInViewport();
    await expect(tree(page)).toBeInViewport();
    await expect(page).toHaveURL(/\/items$/);
  });

  test('a long item path is readable in full', async ({ page }) => {
    const path = 'test.' + 'a_rather_long_item_name.'.repeat(3) + 'end';
    await openItems(page, PHONE);
    await page.route('**/api/items/test.string', (route) =>
      route.fulfill({ json: [{ path, name: path, type: 'str', value: '', filename: 'f' }] }),
    );
    await tapItem(page, 'test.string');
    const cell = details(page).getByRole('cell', { name: path }).first();
    await expect(cell).toBeVisible();
    const hidden = await cell.evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(hidden, 'pixels cut off').toBeLessThanOrEqual(0);
  });

  test('the arrow leads back too, and the same item opens again', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await back(page).click();
    await expect(details(page)).not.toBeInViewport();

    await tapItem(page, 'test.string');
    await expect(details(page)).toBeInViewport();
    await back(page).click();
    await expect(details(page)).not.toBeInViewport();

    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a reload keeps the item open, with the tree one step back', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await expect(page).toHaveURL(/select=test\.string/);

    await page.reload();
    await expect(details(page).getByText('test.string').first()).toBeInViewport();

    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a link to an item opens its details, with the tree one step back', async ({ page }) => {
    await openItems(page, PHONE, '?select=test.number');
    await expect(details(page).getByText('test.number').first()).toBeInViewport();
    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
    await expect(tree(page)).toBeInViewport();
  });

  test('the tree keeps its scroll position behind the details', async ({ page }) => {
    await openItems(page, PHONE);
    await page.locator('#btn-tree-more').click();
    await page.getByRole('menuitem', { name: 'Alle aufklappen' }).click();
    const viewport = page.locator('.item-tree .p-virtualscroller');
    const scrollDown = () => viewport.evaluate((e) => (e.scrollTo(0, 600), e.scrollTop));
    await expect.poll(scrollDown, 'the expanded rows are there').toBe(600);
    await expect(async () => {
      await viewport.click({ position: { x: 150, y: 312 } }); // centre of a row
      await expect(details(page)).toBeInViewport({ timeout: 500 });
    }).toPass();
    expect(await viewport.evaluate((e) => e.scrollTop)).toBe(600);

    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
    expect(await viewport.evaluate((e) => e.scrollTop)).toBe(600);
  });

  test('the menu leads from the details to another page and to the plain tree', async ({
    page,
  }) => {
    const open = async (section: string, entry: string): Promise<void> => {
      await page.locator('.hamburger').click();
      await expect(page.locator('.drawer')).toHaveClass(/drawer-open/);
      const group = page.locator('.drawer-section', { hasText: section });
      if (!(await group.evaluate((e) => e.classList.contains('open')))) {
        await group.getByRole('button').click();
      }
      const link = group.getByRole('link', { name: entry, exact: true });
      await link.click();
    };
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await open('Items', 'Item Baum');
    await expect(details(page)).not.toBeInViewport();
    await expect(tree(page)).toBeInViewport();

    await tapItem(page, 'test.string');
    await open('Items', 'Struktur Templates');
    await expect(page).toHaveURL(/\/items\/structs$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/items\?select=test\.string$/);
    await expect(details(page)).toBeInViewport();
    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
    await expect(tree(page)).toBeInViewport();
  });

  test('editing an item fills the screen and back leads to the details', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await openEditDialog(page);

    await expect.poll(() => dialog(page).boundingBox()).toEqual({ x: 0, y: 0, ...PHONE });
    const arrow = (await dialog(page).locator('.p-dialog-close-button').boundingBox())!;
    expect(arrow.x, 'arrow is at the top left').toBeLessThan(20);

    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await expect(details(page)).toBeInViewport();

    await openEditDialog(page);
    await dialog(page).locator('.p-dialog-close-button').click();
    await expect(dialog(page)).toBeHidden();
    await expect(details(page)).toBeInViewport();

    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
  });

  test('a dialog closed by its own button leaves no extra step back', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await openEditDialog(page);
    await page.getByRole('button', { name: 'Sichern' }).click();
    await expect(dialog(page)).toBeHidden();
    await page.goBack();
    await expect(tree(page)).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('forward opens the item and the unchanged form again', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await expect(details(page)).toBeInViewport();
    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
    await page.goForward();
    await expect(details(page)).toBeInViewport();
    await expect(page).toHaveURL(/select=test\.string/);

    await openEditDialog(page);
    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await page.goForward();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await expect(draftNotice(page)).toBeHidden();

    await page.goBack();
    await expect(details(page)).not.toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('back leaves a changed form at once and keeps the input', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await openEditDialog(page);
    const remark = dialog(page).locator('app-attribute-value-input input[type=text]').last();
    await remark.fill('changed remark');

    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await expect(details(page)).toBeInViewport();
    await draftNotice(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(remark).toHaveValue('changed remark');
    await expect(draftNotice(page)).toBeHidden();

    await dialog(page).locator('.p-dialog-close-button').click();
    await expect(dialog(page)).toBeHidden();
    await expect(draftNotice(page)).toBeVisible();
    await page.goForward();
    await expect(remark).toHaveValue('changed remark');

    await page.goBack();
    await draftNotice(page).getByRole('button', { name: 'Verwerfen' }).click();
    await expect(draftNotice(page)).toBeHidden();
    await openEditDialog(page);
    await expect(remark).toHaveValue('fixture remark');
    await page.goBack();
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a new item keeps its input too, until another item is opened', async ({ page }) => {
    await openItems(page, PHONE);
    const name = dialog(page).locator('input[data-dialog-focus]');
    await page.locator('#btn-new-item').click();
    await name.fill('lamp');
    await page.goBack();
    await draftNotice(page).getByRole('button', { name: 'Weiter bearbeiten' }).click();
    await expect(name).toHaveValue('lamp');
    await page.goBack();
    await expect(draftNotice(page)).toBeVisible();
    await tapItem(page, 'test.string');
    await expect(draftNotice(page)).toBeHidden();
  });

  test('forward does not bring back a form closed by its own button', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await openEditDialog(page);
    await page.getByRole('button', { name: 'Sichern' }).click();
    await expect(dialog(page)).toBeHidden();
    await page.goForward();
    await expect(details(page)).toBeInViewport();
    await expect(dialog(page)).toBeHidden();
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('a confirmation stays a small dialog, and back closes only it', async ({ page }) => {
    await openItems(page, PHONE);
    await tapItem(page, 'test.string');
    await page.locator('#btn-item-more-actions').click();
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
    await expect(dialog(page)).toBeVisible();
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.width).toBeLessThan(PHONE.width);
    expect(box.height).toBeLessThan(PHONE.height);

    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await expect(details(page)).toBeInViewport();
    await page.goForward();
    await expect(page).toHaveURL(/select=test\.string/);
    await expect(dialog(page), 'forward does not repeat the question').toBeHidden();
  });
});

test('desktop shows tree and details side by side without extra history', async ({ page }) => {
  await openItems(page, DESKTOP);
  await tapItem(page, 'test.string');
  await expect(details(page).getByText('test.string').first()).toBeVisible();
  await expect(tree(page)).toBeInViewport();
  await expect(back(page)).toBeHidden();

  await openEditDialog(page);
  await dialog(page).locator('app-attribute-value-input input[type=text]').last().fill('changed');
  await dialog(page).locator('.p-dialog-close-button').click();
  await expect(dialog(page)).toBeHidden();

  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);
});
