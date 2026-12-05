import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end smoke tests against a real server + Postgres (test plan §3).
 * Prerequisites: `npm run build`, `npm run db:up`, then run the server with
 *   SERVE_CLIENT=true EMAIL_PROVIDER=console BOOTSTRAP_CC_EMAIL=cc@e2e.test
 * and its stdout redirected to the file named by E2E_SERVER_LOG (codes are read from it).
 * Run: npx playwright test -c e2e
 */
const mobileMatrix = process.env.E2E_MOBILE_MATRIX === '1';
const edge = process.env.E2E_BROWSER_CHANNEL ?? 'msedge';

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3999',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone',
      use: mobileMatrix
        ? { ...devices['iPhone 13'], browserName: 'webkit' }
        : { ...devices['iPhone 13'], browserName: 'chromium', channel: edge },
    },
    ...(mobileMatrix
      ? [
          {
            name: 'mobile-chrome',
            use: { ...devices['Pixel 7'], browserName: 'chromium' as const, channel: 'chrome' },
          },
        ]
      : []),
    { name: 'laptop', use: { channel: edge, viewport: { width: 1366, height: 860 } } },
  ],
});
