import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'rules-engine',
          include: ['packages/rules-engine/test/**/*.test.ts'],
          environment: 'node',
        },
      },
    ],
  },
});
