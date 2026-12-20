import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Smoke test of the real app (Next.js production build + worker) on a throwaway data folder.
 * Uses a locally installed Chrome when PLAYWRIGHT_CHROME is set (no browser download needed).
 */
const dataDir = process.env.BEE_E2E_DATA ?? path.join(os.tmpdir(), `bee-e2e-${process.pid}`);
process.env.BEE_E2E_DATA = dataDir;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3210',
    viewport: { width: 1600, height: 1000 },
    ...(process.env.PLAYWRIGHT_CHROME ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME } } : {}),
  },
  webServer: {
    command: 'node scripts/start.mjs',
    url: 'http://127.0.0.1:3210',
    timeout: 300_000,
    reuseExistingServer: false,
    env: { BEE_DATA_DIR: dataDir },
  },
});
