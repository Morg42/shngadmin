import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAGE_TABS } from '../../src/app/navigation';
import { open, PAGES, type PagePath } from '../support/pages';

/** An inner tab of a page. */
interface Tab {
  /** Value of the `?tab=` parameter, or of the tab itself if the URL has none. */
  id: string;
  /** Translation key of the tab's label. */
  label: string;
}

/** What one image set shows: a page, or one of its inner tabs. */
export interface View {
  path: PagePath;
  tab?: Tab;
}

/** Tabs of the pages that have them; the first one is what the page opens with. */
const TABS: Partial<Record<PagePath, readonly Tab[]>> = {
  '/items': PAGE_TABS.items,
  '/logics/list': PAGE_TABS.logics,
  '/logics/edit/WindLogic': [
    { id: '0', label: 'LOGIC_EDIT.CODE' },
    { id: '1', label: 'LOGIC_EDIT.PARAMETERS' },
  ],
  '/system/systemproperties': PAGE_TABS.systemProperties,
  '/system/config': PAGE_TABS.systemConfig,
  '/schedulers': PAGE_TABS.schedulers,
  '/logs/logger-list': PAGE_TABS.loggers,
  '/services': PAGE_TABS.services,
};

/** Every page, followed by its further tabs. */
export const VIEWS: readonly View[] = PAGES.flatMap((path) => [
  { path },
  ...(TABS[path] ?? []).slice(1).map((tab) => ({ path, tab })),
]);

/** Name of a view, as shown in the report. */
export function viewName({ path, tab }: View): string {
  return tab ? `${path}?tab=${tab.id}` : path;
}

const TRANSLATIONS: unknown = JSON.parse(
  readFileSync(join(__dirname, '../../src/assets/i18n/de.json'), 'utf8'),
);

/** German text of a translation key. */
function translate(key: string): string {
  const text = key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      TRANSLATIONS,
    );
  if (typeof text !== 'string') {
    throw new Error(`no translation for ${key}`);
  }
  return text;
}

/**
 * Opens a view. A tab is chosen with its button, which every version of the app
 * has; phones without a tab bar take it from the URL.
 */
export async function openView(page: Page, { path, tab }: View): Promise<void> {
  await open(page, path);
  if (!tab) {
    return;
  }
  const label = translate(tab.label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const button = page.getByRole('tab', { name: new RegExp(`^${label}`) });
  if (await button.isVisible()) {
    // an old layout can leave the button off the screen, out of reach of the mouse
    await button.dispatchEvent('click');
    await expect(button).toHaveAttribute('aria-selected', 'true');
  } else {
    await page.goto(`${path}?tab=${tab.id}`);
    await expect(page.locator(`[role=tabpanel][id$="_tabpanel_${tab.id}"]`)).toBeVisible();
  }
  await page.waitForLoadState('networkidle');
}
