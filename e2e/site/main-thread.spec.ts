import { expect, test, type Page } from '@playwright/test';

/**
 * 12-12: PageSpeed (Lighthouse on machines with no graphics card) gave the home 58 on phones and 70 on computers,
 * all of it Total Blocking Time: one task of about two seconds while the 3D pads built their light and shaders,
 * because a canvas on the page is read back as soon as it is drawn on and the read waits for the graphics process.
 * Here Chromium draws WebGL on the processor, like those machines and GitHub's: the pads must still arrive, and no
 * task may hold the page for long. Before the fix the longest task here was about 18 seconds (Playwright's Chromium
 * counts as a driven browser, so the stage runs in its light mode, soft.ts); after it, a few hundred milliseconds.
 * Three seconds leaves room for a machine busy with other tests.
 * The code it checks: site/src/look3d/stage.ts (warmUp), site/src/core/pause.ts; site/test/main-thread.test.ts.
 */
test.use({ launchOptions: { args: ['--use-angle=swiftshader-webgl'] } });

const LONGEST_MS = 3000;

const quiet = async (page: Page) => {
  await page.route('**/api/geo', (r) => r.fulfill({ json: { country: 'US', region: 'NY' } }));
  await page.addInitScript(() => {
    try { localStorage.setItem('bw-site-lang', 'no'); localStorage.setItem('bw-site-consent', 'denied'); } catch { /* private mode */ }
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });
  });
};

test.describe('the page never waits for the 3D pads', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'long tasks are measured in Chromium');
  test.beforeEach(async ({ page }) => { await quiet(page); });

  for (const url of ['/', '/features/money/']) {
    test(`${url}: the pads arrive and no task holds the page for seconds`, async ({ page }) => {
      test.slow();
      await page.goto(url);
      // the canvas on the page becomes the one three.js draws on (a fresh canvas is 300 wide)
      await expect.poll(() => page.evaluate(() => document.querySelector<HTMLCanvasElement>('#gl')?.width ?? 0), { timeout: 30_000 }).not.toBe(300);
      await expect.poll(() => page.evaluate(() => document.querySelectorAll('#gl').length)).toBe(1);
      await page.waitForTimeout(2500);
      const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
      test.info().annotations.push({ type: 'long tasks (ms)', description: long.join(', ') || 'none' });
      expect(Math.max(0, ...long), `long tasks: ${long.join(', ')} ms`).toBeLessThan(LONGEST_MS);
    });
  }
});
