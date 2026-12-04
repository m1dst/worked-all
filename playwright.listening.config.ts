/**
 * 019 follow-up: a local site with synthetic data for the owner's AC8 listening pass
 * (docs/ACCEPTANCE.md). Port 8796 and its own state folder. Start the server first and leave it
 * running, then seed it; the seeding reuses that server:
 *   npx tsx scripts/e2e-server.ts --port 8796
 *   npx playwright test -c playwright.listening.config.ts
 * The pages to listen to, and a test entrant's sign-in details, are written to
 * test-results/listening/site.md (git-ignored).
 */
import { defineConfig, devices } from '@playwright/test';

process.env.WA_E2E_PORT ??= '8796';
const port = Number(process.env.WA_E2E_PORT);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/listening',
  testMatch: '*.spec.ts',
  timeout: 600_000,
  workers: 1,
  reporter: [['list']],
  outputDir: 'test-results/listening-playwright',
  use: { baseURL },
  projects: [{ name: 'prepare', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: `npx tsx scripts/e2e-server.ts --port ${port}`, url: `${baseURL}/api/v1/config`, timeout: 240_000, reuseExistingServer: true },
});
