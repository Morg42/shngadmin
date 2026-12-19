import { expect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { Mode, Outcome, Side } from './contract.mjs';
import { scrollArea, scrollAreas } from './scroll-areas';
import { openView, viewName, VIEWS, type View } from './views';

/** Time the browser clock is fixed to; earlier than now, so the mocked session token is valid. */
const NOW = new Date('2026-01-15T12:00:00+01:00');

const OUT = process.env['VISUAL_OUT'] ?? 'visual-results';
const SIDE: Side = process.env['VISUAL_SIDE'] === 'after' ? 'after' : 'before';

/**
 * Holds the app's entry script back until every font is there, as the app
 * measures text once: the underline of a tab bar keeps the width it had then.
 */
async function loadFontsFirst(page: Page): Promise<void> {
  await page.route('**/main.js', async (route) => {
    await page.evaluate(async () => {
      const links = document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]');
      await Promise.all(
        [...links].map(
          (link) => link.sheet ?? new Promise((resolve) => link.addEventListener('load', resolve)),
        ),
      );
      await Promise.all([...document.fonts].map((font) => font.load()));
    });
    await route.continue();
  });
}

/**
 * Waits until the app has ended every enter and leave animation on show. An
 * element keeps its animation classes, and with them another anti-aliasing, for
 * a moment after the animation itself; hidden elements keep them for good.
 */
async function animationsEnded(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[class*="-enter-active"], [class*="-leave-active"]')].every(
      (element) => !element.checkVisibility(),
    ),
  );
}

/**
 * Opens a page and fails if it did not render completely: the app threw, or it
 * requested something that neither the dev server nor the fixtures answered.
 */
async function render(page: Page, view: View): Promise<void> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (response.status() >= 400 && !pathname.startsWith('/api/stream')) {
      problems.push(`${response.status()} ${pathname}`);
    }
  });
  await page.clock.setFixedTime(NOW);
  await loadFontsFirst(page);
  try {
    await openView(page, view);
    await page.evaluate(() => document.fonts.ready);
    await animationsEnded(page);
  } catch (error) {
    // what the page reported explains a failed open() better than its timeout does
    problems.push(String(error).split('\n', 1)[0]);
  }
  if (problems.length > 0) {
    throw new Error(problems.join('; '));
  }
}

/**
 * Compares the whole page as it is laid out, then every inner scroll area at
 * each of its scroll positions. Returns the names of the images taken and, for
 * areas too long to compare completely, how much of them was compared.
 */
async function compare(page: Page, slug: string): Promise<{ images: string[]; partly?: string }> {
  const images = [`${slug}.png`];
  const partly: string[] = [];
  await expect.soft(page).toHaveScreenshot(images[0], { fullPage: true });
  for (const [a, { locator, positions, total }] of (await scrollAreas(page)).entries()) {
    if (total > positions.length) {
      partly.push(`area ${a + 1}: ${positions.length} of ${total} positions compared`);
    }
    for (const [p, position] of positions.entries()) {
      const image = `${slug}-area${a + 1}-${p + 1}.png`;
      await scrollArea(locator, position);
      await expect.soft(locator).toHaveScreenshot(image);
      images.push(image);
    }
    await scrollArea(locator, positions[0]);
  }
  return { images, partly: partly.join(', ') || undefined };
}

for (const view of VIEWS) {
  const path = viewName(view);
  test(path, async ({ page }, testInfo) => {
    const mode = testInfo.project.name as Mode;
    const slug = path.slice(1).replaceAll(/\/|\?tab=/g, '-');
    const outcomeFile = (side: Side): string => join(OUT, 'outcomes', side, mode, `${slug}.json`);
    const report = (status: Outcome['status'], detail?: string, images?: string[]): void => {
      const outcome: Outcome = { mode, path, status, detail, images };
      mkdirSync(dirname(outcomeFile(SIDE)), { recursive: true });
      writeFileSync(outcomeFile(SIDE), JSON.stringify(outcome));
    };

    // the before side only records its images, the after side compares with them
    if (SIDE === 'after' && !existsSync(testInfo.snapshotPath(`${slug}.png`))) {
      report('not-comparable', 'no image of the before side');
      test.skip(true, 'not comparable: no image of the before side');
    }
    try {
      await render(page, view);
    } catch (error) {
      const reason = `${SIDE} side did not render: ${stripVTControlCharacters(String(error))}`;
      report('not-comparable', reason);
      test.skip(true, `not comparable: ${reason}`);
    }

    const { images, partly } = await compare(page, slug);
    if (SIDE === 'before') {
      report('rendered', partly, images);
      return;
    }
    const errors = testInfo.errors.map((error) => stripVTControlCharacters(error.message ?? ''));
    const before = (JSON.parse(readFileSync(outcomeFile('before'), 'utf8')) as Outcome).images;
    if (errors.some((message) => message.includes('two consecutive stable screenshots'))) {
      report('not-comparable', 'the page does not hold still', images);
    } else if (errors.length > 0 || before?.length !== images.length) {
      const count =
        before?.length === images.length ? '' : `, before side has ${before?.length} images`;
      const detail = `${errors.length} of ${images.length} images differ${count}`;
      report('different', [detail, partly].filter(Boolean).join('; '), images);
    } else {
      report('same', partly, images);
    }
  });
}
