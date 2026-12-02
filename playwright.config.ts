/**
 * End-to-end tests (004): the real Worker and SPA on a fresh local D1, at desktop and phone widths.
 * `WA_E2E_BASE_URL` points the tests at an already-running site and skips the local server.
 */
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.WA_E2E_PORT ?? 8788);
const baseURL = process.env.WA_E2E_BASE_URL ?? `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } },
  ],
  ...(process.env.WA_E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: `npx tsx scripts/e2e-server.ts --port ${port}`,
          url: `${baseURL}/api/v1/config`,
          timeout: 240_000,
          reuseExistingServer: false,
          stdout: 'pipe',
        },
      }),
});
