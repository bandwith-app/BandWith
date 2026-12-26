import { defineConfig, devices } from '@playwright/test';
import { PROD_BUILD, serveCommand } from './build';

/**
 * The web app as it is released: the production build, with the service worker
 * that opens it offline. The app's suite (playwright.config.ts) serves a demo
 * build; until 2026-12-26 nothing tried the released one, and a worker that no
 * browser would install got as far as the 2.0 candidate.
 *
 * It never reaches our servers: the build is given an address that doesn't
 * exist (build.ts), so what opens is the page before signing in.
 */
const PORT = Number(process.env.PROD_E2E_PORT || 4323);
const CI = !!process.env.CI;

export default defineConfig({
  testDir: './prod',
  outputDir: './.results-prod',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: 1,
  reporter: CI ? [['github'], ['list'], ['html', { open: 'never', outputFolder: './.report' }]] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Playwright drives service workers in Chromium only.
  projects: [{ name: 'prod-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: serveCommand(PROD_BUILD, `vite preview --outDir e2e/.prod --host 127.0.0.1 --port ${PORT} --strictPort`),
    cwd: '..',
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !CI,
    timeout: 300_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
