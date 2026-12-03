/**
 * The acceptance audit's browser checks (014; WORKED_ALL_SPEC §13 AC5, AC7, AC8): its own fresh
 * local installation (port 8792, its own state folder), so it never shares state with the e2e
 * suite or the rehearsal. `npm run acceptance` runs it; it can also be run on its own.
 */
import { defineConfig, devices } from '@playwright/test';

process.env.WA_E2E_PORT ??= '8792';
const port = Number(process.env.WA_E2E_PORT);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/acceptance',
  testMatch: '*.spec.ts',
  // Its own folder: Playwright empties its output folder, and test-results/acceptance/ holds the command's logs.
  outputDir: 'test-results/acceptance-playwright',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 600_000,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npx tsx scripts/e2e-server.ts --port ${port}`,
    url: `${baseURL}/api/v1/config`,
    timeout: 240_000,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
});
