import { defineConfig, devices } from '@playwright/test';
import { join } from 'node:path';
import type { Mode, VisualEnv } from './e2e/visual/contract.mjs';

/** Before/after comparison of the pages per display mode, run by scripts/visual-compare.mts. */
const env: Partial<Record<keyof VisualEnv, string>> = process.env;
const out = env.VISUAL_OUT ?? join(__dirname, 'visual-results');

const touch = { isMobile: true, hasTouch: true };
const viewports: Record<Mode, object> = {
  phone: { viewport: { width: 390, height: 844 }, ...touch },
  tablet: { viewport: { width: 768, height: 1024 }, ...touch },
  desktop: { viewport: { width: 1440, height: 900 } },
};

export default defineConfig({
  testDir: './e2e/visual',
  testMatch: '**/*.visual.ts',
  fullyParallel: true,
  workers: '80%',
  // a page takes one image per scroll position of each of its scroll areas
  timeout: 120_000,
  outputDir: join(out, 'test-results', env.VISUAL_SIDE ?? 'before'),
  snapshotPathTemplate: join(out, 'before', '{projectName}', '{arg}{ext}'),
  reporter: [
    ['html', { outputFolder: join(out, 'report', env.VISUAL_SIDE ?? 'before'), open: 'never' }],
  ],
  expect: {
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', threshold: 0, maxDiffPixels: 0 },
  },
  use: {
    actionTimeout: 10_000,
    baseURL: env.VISUAL_URL,
    // re-rasterised parts of a page can differ by a few anti-aliased pixels
    launchOptions: { args: ['--disable-partial-raster', '--disable-gpu'] },
    colorScheme: 'light',
    contextOptions: { reducedMotion: 'reduce' },
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  },
  projects: Object.entries(viewports).map(([name, use]) => ({
    name,
    use: { ...devices['Desktop Chrome'], ...use },
  })),
});
