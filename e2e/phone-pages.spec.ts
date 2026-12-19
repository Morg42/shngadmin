import { expect, test, type Locator, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Content of single pages that has to be readable and reachable on phones. */

test.use({ viewport: { width: 390, height: 660 }, isMobile: true, hasTouch: true });

/** Opens a page against the mocked API and waits until its content is rendered. */
async function open(page: Page, path: string): Promise<void> {
  await mockApi(page);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/** Texts of the matched elements that are taller than the box they are shown in. */
function cutOff(elements: Locator): Promise<string[]> {
  return elements.evaluateAll((all) =>
    all
      .filter((e) => e.scrollHeight > e.clientHeight + 1)
      .map((e) => e.textContent?.trim().slice(0, 40) ?? ''),
  );
}

test('system properties show every value in full', async ({ page }) => {
  await open(page, '/system/systemproperties');
  await expect(page.locator('.info-content > span').nth(1)).toBeVisible();
  expect(await cutOff(page.locator('.info-content > span'))).toEqual([]);
});

test('the installed version of a package can be scrolled to on tablets', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await open(page, '/system/systemproperties');
  await page.getByRole('tab').nth(2).click();
  const newest = page
    .locator('#package_check2 tr', { has: page.locator('a') })
    .first()
    .locator('td')
    .last();
  await newest.scrollIntoViewIfNeeded();
  await expect(newest).toBeInViewport({ ratio: 1 });
});

test('system properties put the label above a value of full width', async ({ page }) => {
  await open(page, '/system/systemproperties');
  const label = page.locator('.info-content > span', { hasText: 'SmartHomeNG Version:' });
  const value = label.locator('+ span');
  const [labelBox, valueBox] = [(await label.boundingBox())!, (await value.boundingBox())!];
  expect(valueBox.y).toBeGreaterThanOrEqual(labelBox.y + labelBox.height - 1);
  expect(valueBox.width).toBeGreaterThan(340);
  await expect(page.locator('.info-content img:visible')).toHaveCount(0);
});

test('packages are a list with the installed version, a tap shows the rest', async ({ page }) => {
  await open(page, '/system/systemproperties?tab=pypi');
  const row = page.getByRole('button', { name: /cherrypy/ });
  await expect(row).toContainText('14.2.0');
  await expect(
    row.getByRole('img', { name: 'Version geeignet, neuere Version verfügbar' }),
  ).toBeVisible();

  await row.click();
  const fields = page.locator('.record-details');
  await expect(fields).toBeInViewport();
  await expect(fields).toContainText('18.0.1');
  await expect(page).toHaveURL(/\?tab=pypi$/);

  await page.goBack();
  await expect(fields).not.toBeInViewport();
  await expect(row).toBeInViewport();
  await expect(page).toHaveURL(/\?tab=pypi$/);
});

for (const tab of ['yaml', 'converter']) {
  test(`services, ${tab}: source and result are below each other`, async ({ page }) => {
    await open(page, `/services?tab=${tab}`);
    const panels = page.locator('p-tabpanel:not([hidden]) .editors-panel');
    const [source, result] = [
      (await panels.nth(0).boundingBox())!,
      (await panels.nth(1).boundingBox())!,
    ];
    expect(result.y).toBeGreaterThanOrEqual(source.y + source.height - 1);
    for (const box of [source, result]) {
      expect(box.width).toBeGreaterThan(340);
      expect(box.height).toBeGreaterThan(150);
    }
    expect(result.y + result.height).toBeLessThanOrEqual(660);
  });
}
