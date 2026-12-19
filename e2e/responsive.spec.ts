import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './support/mock-api';

/**
 * Layout contract for small viewports, checked by measuring the rendered
 * pages instead of comparing screenshots: a page never pans sideways, its
 * navigation stays on screen and no control is cut off where it cannot be
 * scrolled to.
 */

const PAGES = [
  '/dashboard',
  '/items',
  '/items/config',
  '/items/structs',
  '/items/struct_config',
  '/logics/list',
  '/logics/edit/WindLogic',
  '/logics/groups',
  '/plugins',
  '/plugins/config',
  '/system/systemproperties',
  '/system/config',
  '/schedulers',
  '/schedulers/threads',
  '/logs/display',
  '/logs/logger-list',
  '/logs/logging-configuration',
  '/services',
  '/services/functions',
  '/scenes/list',
  '/scenes/config',
];

const VIEWPORTS = [
  { name: 'phone', width: 412, height: 839 },
  { name: 'small phone', width: 360, height: 640 },
  { name: 'tablet', width: 768, height: 1024 },
];

/** Opens a page against the mocked API and waits until its content is rendered. */
async function open(page: Page, path: string): Promise<void> {
  await mockApi(page);
  await page.goto(path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(
    page.locator('.shng-page-header, .shngbody, .shngbody2, .file-editor-outer').first(),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/**
 * Labels of the buttons that a non-scrollable ancestor cuts off horizontally,
 * so that no scrolling or panning brings them into view.
 */
function clippedButtons(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const isClipped = (button: Element): boolean => {
      const box = button.getBoundingClientRect();
      if (box.width === 0 || getComputedStyle(button).visibility === 'hidden') {
        return false;
      }
      for (let parent = button.parentElement; parent; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent).overflowX;
        if (overflow === 'auto' || overflow === 'scroll') {
          return false;
        }
        const clip = parent.getBoundingClientRect();
        if (overflow === 'hidden' && (box.right > clip.right + 1 || box.left < clip.left - 1)) {
          return true;
        }
      }
      return false;
    };
    return [...document.querySelectorAll('button')]
      .filter(isClipped)
      .map((b) => b.getAttribute('aria-label') || b.textContent?.trim() || b.title || b.className);
  });
}

for (const { name, width, height } of VIEWPORTS) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'de-DE' });

    for (const path of PAGES) {
      test(`${path} fits the screen`, async ({ page }) => {
        await open(page, path);

        const size = await page.evaluate(() => ({
          layoutWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
        }));
        expect.soft(size.layoutWidth, 'layout width').toBe(width);
        expect.soft(size.scrollWidth, 'page width').toBeLessThanOrEqual(width);
        expect.soft(size.scrollHeight, 'page height').toBeLessThanOrEqual(height);
        expect.soft(await clippedButtons(page), 'clipped buttons').toEqual([]);

        const hamburger = await page.locator('.hamburger').boundingBox();
        expect(hamburger, 'hamburger is rendered').not.toBeNull();
        expect(hamburger!.x + hamburger!.width, 'hamburger right edge').toBeLessThanOrEqual(width);
      });
    }
  });
}

test.describe('menu bar', () => {
  // The narrowest viewports of the compact and the full bar, see the breakpoints in styles.css.
  for (const width of [981, 1281]) {
    for (const language of ['de', 'en', 'fr']) {
      test(`fits into one row at ${width}px in ${language}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 700 });
        await mockApi(page, { language, user: 'admin' });
        await page.goto('/dashboard');
        await expect(page.locator('.topnav .dropdown').first()).toBeVisible();
        await page.waitForLoadState('networkidle');

        const tops = await page
          .locator('.topnav > *')
          .evaluateAll((entries) =>
            entries
              .filter((e) => e.getClientRects().length)
              .map((e) => Math.round(e.getBoundingClientRect().top)),
          );
        expect(new Set(tops).size).toBe(1);
      });
    }
  }
});
