import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts', 'apps/**/*.test.tsx', 'tests/**/*.test.ts'],
    testTimeout: 20_000,
    exclude: ['**/node_modules/**', '**/.next/**'],
    environment: 'node',
  },
});
