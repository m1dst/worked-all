import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const runtimeTests = ['packages/rules-engine/test/runtime/**/*.test.ts'];
const benchTests = ['packages/rules-engine/bench/**/*.bench-test.ts'];
const workerBench = ['apps/worker/bench/**/*.bench-test.ts'];
// The local radio-kit link lives beside this repository (file:../radio-kit).
const fs = { allow: [fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(new URL('../radio-kit', import.meta.url))] };

// 003: the Worker's D1 schema, applied to Miniflare's D1 before each test file.
const migrations = await readD1Migrations(fileURLToPath(new URL('./migrations', import.meta.url)));
// Migrates D1 and resets it before each test. Windows: run Workers projects from an upper-case
// drive path (L:\...); a lower-case one (l:\...) makes the pool lose the Vitest runner.
const workerSetup = fileURLToPath(new URL('./apps/worker/test/setup.ts', import.meta.url));
const workerPlugin = () =>
  cloudflareTest({ wrangler: { configPath: './apps/worker/wrangler.test.jsonc' }, miniflare: { bindings: { TEST_MIGRATIONS: migrations } } });

export default defineConfig({
  test: {
    projects: [
      {
        // 003: pure reference-data logic, in Node.
        server: { fs },
        test: { name: 'refdata', include: ['packages/refdata/test/**/*.test.ts'], environment: 'node' },
      },
      {
        // 003: the Worker's scheduled jobs and the organiser CLI's commands, over Miniflare D1 in workerd.
        server: { fs },
        plugins: [workerPlugin()],
        test: {
          name: 'worker',
          include: [
            'apps/worker/test/**/*.test.ts',
            'scripts/refdata/**/*.test.ts',
            'scripts/entrants/**/*.test.ts',
            'scripts/scoring/**/*.test.ts',
            'scripts/archive/**/*.test.ts',
            'scripts/results/**/*.test.ts',
            'scripts/wrapped/**/*.test.ts',
            'scripts/activity/**/*.test.ts',
            'scripts/admin/**/*.test.ts',
            'scripts/acceptance/**/*.test.ts',
          ],
          exclude: ['**/*.node.test.ts', '**/node_modules/**'],
          setupFiles: [workerSetup],
          testTimeout: 30_000,
        },
      },
      {
        // 008: admin commands that need Node (files, git, Wrangler, a local D1 through openD1);
        // 009: setup, deploy, doctor and the CI checks, over a fake account.
        server: { fs },
        test: {
          name: 'admin-node',
          include: [
            'scripts/admin/**/*.node.test.ts',
            'scripts/ops/**/*.node.test.ts',
            'scripts/playground/**/*.node.test.ts',
            'scripts/acceptance/**/*.node.test.ts',
            'tests/acceptance/**/*.node.test.ts',
            'scripts/watch/**/*.node.test.ts',
            'scripts/wrapped/**/*.node.test.ts',
          ],
          environment: 'node',
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
      {
        // 003 budgets: each scheduled step in workerd (opt-in with `npm run bench`).
        server: { fs },
        plugins: [workerPlugin()],
        test: { name: 'bench-worker', include: workerBench, setupFiles: [workerSetup], testTimeout: 120_000 },
      },
      {
        // 004: the site's components and pages, in a browser environment.
        server: { fs },
        plugins: [react()],
        resolve: { dedupe: ['react', 'react-dom'] },
        test: {
          name: 'web',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          setupFiles: ['./apps/web/src/test-setup.ts'],
          execArgv: ['--no-experimental-webstorage'],
        },
      },
      {
        // 036: the web app's build-time code (Vite plugins), in Node.
        test: { name: 'web-build', include: ['apps/web/tooling/**/*.test.ts'], environment: 'node', passWithNoTests: true },
      },
      {
        // Everything, in Node.
        server: { fs },
        test: { name: 'rules-engine', include: ['packages/rules-engine/test/**/*.test.ts'], environment: 'node' },
      },
      {
        // The same presets and fixtures inside workerd, the Cloudflare Workers runtime (FR-041).
        server: { fs },
        plugins: [cloudflareTest({ wrangler: { configPath: './packages/rules-engine/test/wrangler.test.jsonc' } })],
        test: { name: 'rules-engine-workers', include: runtimeTests },
      },
      {
        // ...and in a browser environment, as the upload preview will run (FR-041).
        server: { fs },
        test: { name: 'rules-engine-browser', include: runtimeTests, environment: 'jsdom' },
      },
      // Benchmarks (002 T079): opt-in with `npm run bench`; `npm test` names the projects above.
      {
        server: { fs },
        plugins: [cloudflareTest({ wrangler: { configPath: './packages/rules-engine/test/wrangler.test.jsonc' } })],
        test: { name: 'bench-workers', include: benchTests, testTimeout: 120_000 },
      },
      {
        server: { fs },
        test: { name: 'bench-node', include: [...benchTests, 'apps/web/bench/**/*.bench-test.ts'], environment: 'node', testTimeout: 120_000 },
      },
    ],
  },
});
