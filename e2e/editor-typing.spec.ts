import { expect, test } from '@playwright/test';
import { mockApi } from './support/mock-api';

/** Text typed into the code editor on a slow device arrives in the order of the keys. */

const TEXT = '# changed the quick brown fox jumps ';

test.use({ viewport: { width: 390, height: 660 }, isMobile: true, hasTouch: true });

test('fast typing on a slow device keeps the letters in order', async ({ page }) => {
  await mockApi(page);
  await page.goto('/items/config');
  await page.locator('.record').first().click();
  const code = page.locator('.detail-pane-open .cm-content');
  await expect(code).toHaveAttribute('contenteditable', 'true');
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 8 });
  await code.click();
  for (let i = 0; i < 4; i++) await page.keyboard.type(TEXT);
  await expect(code).toContainText(TEXT.repeat(4).trim());
});
