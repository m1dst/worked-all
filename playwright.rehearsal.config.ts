/**
 * The season rehearsal (013 US2; research R2): `npm run rehearse`. Its own fresh local installation
 * (port 8790, its own state folder), so it never shares state with the main e2e suite.
 */
import { defineConfig, devices } from '@playwright/test';

process.env.WA_E2E_PORT ??= '8790';
const port = Number(process.env.WA_E2E_PORT);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/rehearsal',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 600_000,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx tsx scripts/e2e-server.ts --port ${port}`,
    url: `${baseURL}/api/v1/config`,
    timeout: 240_000,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
});
