import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    restoreMocks: true,
    coverage: {
      include: ['src/**/*.ts'],
      thresholds: { lines: 90 },
    },
  },
});
