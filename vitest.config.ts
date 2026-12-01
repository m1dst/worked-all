import { fileURLToPath } from 'node:url';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const runtimeTests = ['packages/rules-engine/test/runtime/**/*.test.ts'];
const benchTests = ['packages/rules-engine/bench/**/*.bench-test.ts'];
// The local radio-kit link lives beside this repository (file:../radio-kit).
const fs = { allow: [fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(new URL('../radio-kit', import.meta.url))] };

export default defineConfig({
  test: {
    projects: [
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
        test: { name: 'bench-node', include: benchTests, environment: 'node', testTimeout: 120_000 },
      },
    ],
  },
});
