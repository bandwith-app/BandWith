import { test, expect, fakeDate, FIXED_NOW, type App } from '../fixtures';
import { openEvent, eventDetail, SEED } from '../support/flows';

/**
 * The web app with no signal (Codex review 12-13 B6). Before the shell
 * worker (src/sw/shellWorker.ts), a gig saved for offline use on the web
 * could not be reached once the page was gone: the browser had nothing to
 * open. Now the app shell comes from the worker and the saved gig (its live
 * pack, on the device) opens with the network off.
 *
 * Chromium only (Playwright drives service workers there); the worker is
 * turned on with the test flag, as it is meant for app.bandwith.fun only.
 */

const prefix = (app: App, source: string) => app.t(source, { time: '§' }).split('§')[0];

async function homeUp(app: App) {
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await app.settle();
}

test('@smoke web: with the network off, the app and a gig saved for offline open again from the device', async ({ app, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'service workers are driven in Chromium only');
  test.slow();
  const { page } = app;

  // The worker is installed and in control (on app.bandwith.fun: by itself).
  await page.evaluate(() => localStorage.setItem('bw:shell-worker', 'on'));
  await page.reload();
  await homeUp(app);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);

  // Online: the gig is opened once, and kept for offline.
  await openEvent(app, SEED.gigToday);
  await expect(eventDetail(app).getByText(prefix(app, 'Offline ready · updated {time}'), { exact: false }).first()).toBeAttached();

  // No signal at all, the worker's own requests included.
  await context.setOffline(true);
  const missing = await page.evaluate(() => fetch('/assets/not-in-the-build.js').then((r) => `answer ${r.status}`, () => 'no network'));
  expect(missing).toBe('no network');

  // A fresh tab, as after closing the browser: the app opens from the worker.
  const tab = await context.newPage();
  await tab.addInitScript(fakeDate, FIXED_NOW.getTime() - Date.now());
  const res = await tab.goto('/');
  expect(res?.fromServiceWorker()).toBe(true);
  // The app itself on the device's data, with its offline bar ("You’re
  // offline · …" or "Offline · updated …"); it opens on the last screen used.
  await expect(tab.getByRole('status').filter({ hasText: /offline/i }).first()).toBeAttached({ timeout: 30_000 });
  await expect(tab.getByText('Velvet Static').first()).toBeVisible();
  await tab.close();

  // And the saved gig opens with its setlist (the app reloaded, offline).
  const again = await page.reload();
  expect(again?.fromServiceWorker()).toBe(true);
  await homeUp(app);
  await openEvent(app, SEED.gigToday);
  const detail = eventDetail(app);
  await expect(detail.getByText(app.t('Offline: the setlist couldn’t be loaded.'))).toHaveCount(0);
  await expect(detail.getByText(prefix(app, 'Offline ready · updated {time}'), { exact: false }).first()).toBeAttached();
  await app.check('saved gig opened offline from the web app shell');
  await context.setOffline(false);
});

test('@smoke web: online, a new page comes from the network (a release reaches people on the next launch)', async ({ app, browserName }) => {
  test.skip(browserName !== 'chromium', 'service workers are driven in Chromium only');
  const { page } = app;
  await page.evaluate(() => localStorage.setItem('bw:shell-worker', 'on'));
  await page.reload();
  await homeUp(app);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
  // Online, the page goes through the worker to the server (network first:
  // the unit tests in src/sw cover a new release replacing the kept one).
  const nav = await page.reload();
  expect(nav?.fromServiceWorker()).toBe(true);
  expect(nav?.status()).toBe(200);
  const kept = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((n) => n.startsWith('bw-shell-'));
    return names.length;
  });
  expect(kept).toBe(1);
});
