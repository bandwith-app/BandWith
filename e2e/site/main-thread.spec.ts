import { expect, test, type Page } from '@playwright/test';

/**
 * 12-12: PageSpeed (Lighthouse on machines with no graphics card) gave the home 58 on phones and 70 on computers,
 * all of it Total Blocking Time: one task of about two seconds while the 3D pads built their light and shaders,
 * because a canvas on the page is read back as soon as it is drawn on and the read waits for the graphics process.
 * Here Chromium draws WebGL on the processor, like those machines and GitHub's: the pads must still arrive, and no
 * task may hold the page for long. Before the fix the longest task here was about 18 seconds (Playwright's Chromium
 * counts as a driven browser, so the stage runs in its light mode, soft.ts); after it, a few hundred milliseconds.
 * Three seconds leaves room for a machine busy with other tests.
 * 12-13: on GitHub's machines (two processors, two tests at once) the graphics work sometimes took more than six
 * seconds, and after six the canvas was shown anyway: the page then waited for the rest, one task of 3.6 to 4.6
 * seconds, about one run in ten. Nothing but the fence shows the canvas now; the last test here holds the fence
 * back for eight seconds to prove it on any machine. A lost context never answers its fence (Chromium and WebKit
 * give null): the canvas then takes its place at once instead of waiting for ever.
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

  test('a graphics process that needs more than six seconds: the canvas waits for it, the page does not', async ({ page }) => {
    test.slow();
    const HELD_MS = 8000;
    // the fence says "not done" for eight seconds, as on a slow machine with no graphics card
    await page.addInitScript((held) => {
      const w = window as unknown as { __fenceAt?: number; __shownAt?: number };
      const P = WebGL2RenderingContext.prototype, fence = P.fenceSync, status = P.getSyncParameter, swap = Element.prototype.replaceWith;
      P.fenceSync = function (...a) { w.__fenceAt ??= performance.now(); return fence.apply(this, a); };
      P.getSyncParameter = function (sync, pname) {
        if (pname === this.SYNC_STATUS && performance.now() - (w.__fenceAt ?? 0) < held) return this.UNSIGNALED;
        return status.call(this, sync, pname);
      };
      Element.prototype.replaceWith = function (...a) { if (this.id === 'gl') w.__shownAt ??= performance.now(); return swap.apply(this, a); };
    }, HELD_MS);
    await page.goto('/features/money/');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __shownAt?: number }).__shownAt ?? 0), { timeout: 30_000 }).toBeGreaterThan(0);
    const { fenceAt, shownAt, width } = await page.evaluate(() => {
      const w = window as unknown as { __fenceAt: number; __shownAt: number };
      return { fenceAt: w.__fenceAt, shownAt: w.__shownAt, width: document.querySelector<HTMLCanvasElement>('#gl')?.width ?? 0 };
    });
    expect(shownAt - fenceAt, 'the canvas was shown before the graphics process had finished').toBeGreaterThanOrEqual(HELD_MS);
    expect(width).not.toBe(300);
    const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
    expect(Math.max(0, ...long), `long tasks: ${long.join(', ')} ms`).toBeLessThan(LONGEST_MS);
  });

  test('a graphics context lost during the wait: the canvas takes its place, nothing waits for ever', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __lost?: boolean };
      const P = WebGL2RenderingContext.prototype, fence = P.fenceSync;
      P.fenceSync = function (...a) { const f = fence.apply(this, a); this.getExtension('WEBGL_lose_context')?.loseContext(); w.__lost = this.isContextLost(); return f; };
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/features/money/');
    await expect.poll(() => page.evaluate(() => document.querySelector<HTMLCanvasElement>('#gl')?.width ?? 0), { timeout: 30_000 }).not.toBe(300);
    expect(await page.evaluate(() => (window as unknown as { __lost?: boolean }).__lost)).toBe(true);
    await expect(page.locator('#gl')).toHaveCount(1);
    await expect(page.locator('.hero h1')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
