import { expect, type Page } from '@playwright/test';
import { mockApi } from './mock-api';

/** Routes of the pages that render against the mocked API. */
export const PAGES = [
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
] as const;

/** A route listed in PAGES. */
export type PagePath = (typeof PAGES)[number];

/** Opens a page against the mocked API and waits until its content is rendered. */
export async function open(page: Page, path: PagePath): Promise<void> {
  await mockApi(page);
  await page.goto(path);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(
    page.locator('.shng-page-header, .shngbody, .shngbody2, .file-editor-outer').first(),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
}
