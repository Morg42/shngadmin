import { expect, test } from '@playwright/test';
import { open } from './support/pages';

test.use({ locale: 'de-DE' });

/** Window sizes of the layouts that show the pages side by side with their labels. */
const VIEWPORTS = {
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1440, height: 900 },
};

for (const [mode, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(mode, () => {
    test.use({ viewport });

    test('the filter and the add button of the plugin configuration have a gap', async ({
      page,
    }) => {
      await open(page, '/plugins/config');
      const filter = await page.locator('.shng-page-header .list-filter').boundingBox();
      const button = await page.locator('.shng-page-header button').boundingBox();
      expect(Math.round(button!.x - (filter!.x + filter!.width))).toBe(12);
    });

    test('system properties of one line are 50px high, longer ones show every line', async ({
      page,
    }) => {
      await open(page, '/system/systemproperties');
      await expect(page.locator('.info-content')).toContainText('wlan0');
      const rows = await page.locator('.info-content > span').evaluateAll((cells) => {
        const textHeight = (cell: Element): number => {
          const range = document.createRange();
          range.selectNodeContents(cell);
          return range.getBoundingClientRect().height;
        };
        // a row is three cells: icon, label, value
        return Array.from({ length: cells.length / 3 }, (_, row) => {
          const [, label, value] = cells.slice(row * 3, row * 3 + 3);
          return {
            height: value.getBoundingClientRect().height,
            oneLine: Math.max(textHeight(label), textHeight(value)) <= 24,
            overflow: value.scrollHeight - value.clientHeight,
          };
        });
      });
      const oneLine = rows.filter((row) => row.oneLine);
      const longer = rows.filter((row) => !row.oneLine);
      expect(oneLine.length).toBeGreaterThan(5);
      expect(oneLine.map((row) => row.height)).toEqual(oneLine.map(() => 50));
      expect(longer.length).toBeGreaterThan(0);
      for (const row of longer) {
        expect(row.height).toBeGreaterThan(50);
        expect(row.overflow).toBeLessThanOrEqual(0);
      }
    });
  });
}
