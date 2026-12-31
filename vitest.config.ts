import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 60_000, // (a whole city takes a while, more so with others being made beside it)
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
