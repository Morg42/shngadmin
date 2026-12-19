import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end specs of the app (`npm run test:e2e`): behaviour, layout and the
 * committed screenshots of the dev-only style guide, against `ng serve` with a
 * mocked backend. The before/after comparison of the pages is separate, see
 * playwright.visual.config.ts.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:4200',
    trace: 'on-first-retry',
  },
  webServer: {
    // /dev/style-guide needs no backend, but the app shell (top nav/auth)
    // still calls it on every route regardless - piping out vite's proxy
    // ECONNREFUSED noise here (not a real error for this suite) keeps a
    // shng-less run's output free of messages that never affect pass/fail.
    command:
      "npm start 2>&1 | grep --line-buffered -vE 'http proxy error:|AggregateError \\[ECONNREFUSED\\]|at internalConnectMultiple \\(node:net|at afterConnectMultiple \\(node:net'",
    url: 'http://localhost:4200',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
