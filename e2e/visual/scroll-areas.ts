import type { Locator, Page } from '@playwright/test';

/** A position to scroll an area to. */
export interface ScrollPosition {
  left: number;
  top: number;
}

/** An element that scrolls its own content, apart from the document. */
export interface ScrollArea {
  locator: Locator;
  /** Positions to compare, row by row; the whole content unless it takes more than the limit. */
  positions: ScrollPosition[];
  /** Number of positions that show the whole content. */
  total: number;
}

/** Most positions compared per area: the first ones and the end. */
const MAX_POSITIONS = 20;

/** Attribute that marks the areas found, numbered in document order. */
const MARK = 'data-visual-scroll';

/** Finds the visible elements of the page that have content outside their scroll window. */
export async function scrollAreas(page: Page): Promise<ScrollArea[]> {
  const positions = await page.evaluate((mark) => {
    const offsets = (size: number, content: number, scrolls: boolean): number[] => {
      const end = scrolls ? content - size : 0;
      if (end <= 1) {
        return [0];
      }
      return [...Array.from({ length: Math.ceil(end / size) }, (_, i) => i * size), end];
    };
    const found: ScrollPosition[][] = [];
    for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
      const { overflowX, overflowY, visibility } = getComputedStyle(element);
      const { clientWidth, clientHeight, scrollWidth, scrollHeight } = element;
      if (visibility === 'hidden' || clientWidth < 2 || clientHeight < 2) {
        continue;
      }
      const lefts = offsets(clientWidth, scrollWidth, /auto|scroll/.test(overflowX));
      const tops = offsets(clientHeight, scrollHeight, /auto|scroll/.test(overflowY));
      if (lefts.length * tops.length > 1) {
        element.setAttribute(mark, String(found.length));
        found.push(tops.flatMap((top) => lefts.map((left) => ({ left, top }))));
      }
    }
    return found;
  }, MARK);
  return positions.map((list, i) => ({
    locator: page.locator(`[${MARK}="${i}"]`),
    positions:
      list.length > MAX_POSITIONS ? [...list.slice(0, MAX_POSITIONS - 1), ...list.slice(-1)] : list,
    total: list.length,
  }));
}

/** Scrolls an area and waits for the frame that renders the new position. */
export async function scrollArea(area: Locator, position: ScrollPosition): Promise<void> {
  await area.evaluate(async (element, { left, top }) => {
    element.scrollTo({ left, top, behavior: 'instant' });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, position);
}
