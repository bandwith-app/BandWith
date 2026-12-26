import { defineConfig } from '@playwright/test';

/** Two accounts on a real local Supabase (.github/workflows/two-people.yml). The tests share one band, so they run in order. */
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.two\.ts$/,
  outputDir: '../.two-results/run',
  timeout: 600_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4329', actionTimeout: 15_000, navigationTimeout: 30_000, trace: 'off' },
  webServer: {
    command: 'pnpm exec vite preview --outDir e2e/.two --host 127.0.0.1 --port 4329 --strictPort',
    cwd: '../..',
    url: 'http://127.0.0.1:4329/',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
