import { test, expect, type Page } from '@playwright/test';

/** The released web app opens with no signal: its worker is installed, with every file of the build. */
test.beforeEach(async ({ context }) => {
  // On another address than app.bandwith.fun the worker is turned on by this flag.
  await context.addInitScript(() => localStorage.setItem('bw:shell-worker', 'on'));
});

const signIn = (page: Page) => page.getByRole('button', { name: /sign in/i }).first();

test('installs, the signal goes, and it opens again', async ({ context, page, baseURL }) => {
  await page.goto('/');
  await expect(signIn(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 45_000 }).toBe(true);

  // The server says 404 to a file it doesn't have, like the real one: that is what refused the worker.
  expect(await page.evaluate(() => fetch('/assets/not-in-the-build.js').then((r) => r.status))).toBe(404);
  const kept = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((n) => n.startsWith('bw-shell-'));
    const paths = (await (await caches.open(names[0])).keys()).map((r) => new URL(r.url).pathname);
    return { names: names.length, page: paths.includes('/index.html'), files: paths.filter((p) => p.startsWith('/assets/')).length };
  });
  expect(kept).toMatchObject({ names: 1, page: true });
  expect(kept.files).toBeGreaterThan(50);

  await context.setOffline(true);
  expect(await page.evaluate(() => fetch('/assets/not-in-the-build.js').then(() => 'answer', () => 'no network'))).toBe('no network');
  await page.close();

  // A new tab, as after closing the browser.
  const tab = await context.newPage();
  const errors: string[] = [];
  tab.on('pageerror', (e) => errors.push(e.message));
  const res = await tab.goto(`${baseURL}/`);
  expect(res?.fromServiceWorker()).toBe(true);
  await expect(signIn(tab)).toBeVisible();
  await expect(tab.getByText('Something went wrong')).toHaveCount(0);
  expect(errors).toEqual([]);
});
