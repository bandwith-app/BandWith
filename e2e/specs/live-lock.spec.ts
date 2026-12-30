import { test, expect, type App } from '../fixtures';
import { openEvent, SEED, intoLive, systemBack } from '../support/flows';
import { stageName, exitLive, liveTransport, songOnScreen, openSetlistView } from '../support/live';

/**
 * The lock in Live (lib/liveLock.ts): after a minute without a touch Live, its setlist and the repertoire (to read)
 * stay open, and everything else asks for the device's own unlock. The device is stood in for by
 * window.__bwLockDevice, which only a development build reads.
 */
const TITLE = SEED.gigToday;

interface Fake {
  platform?: 'ios' | 'android';
  canCheck?: boolean;
  result?: string;
  idleMs?: number;
  asked?: number;
}
const device = (app: App, fake: Fake = {}) =>
  app.page.addInitScript((f) => {
    (window as unknown as { __bwLockDevice: unknown }).__bwLockDevice = { platform: 'ios', idleMs: 600_000, result: 'ok', ...f };
  }, fake);
const set = (app: App, fake: Fake) => app.page.evaluate((f) => void Object.assign((window as unknown as { __bwLockDevice: object }).__bwLockDevice, f), fake);
/** A minute goes by without a touch. */
const idle = async (app: App) => {
  await set(app, { idleMs: 1 });
  await app.page.waitForTimeout(30);
  await app.page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
  await set(app, { idleMs: 600_000 });
};

const live = (app: App) => app.page.locator('[data-bw-live-root]').first();
const sign = (app: App) => app.page.locator('[data-live-locked]').filter({ visible: true }).first();
const lockScreen = (app: App) => app.page.locator('[data-bw-lock-screen]');
const rep = (app: App) => app.page.locator('[data-bw-lock-rep]');
const say = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true }).last();
const song = async (app: App) => (await songOnScreen(app.page).innerText()).trim();

const openLive = async (app: App) => {
  await app.open();
  await openEvent(app, TITLE);
  await intoLive(app);
  await expect(app.page.getByRole('dialog', { name: stageName(app, TITLE) })).toBeAttached();
  await app.settle();
};

/** Whatever can be pressed, focused or read out while locked belongs to what stays open. */
const beyond = (app: App) =>
  app.page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], input, textarea, select, [tabindex]')]
      .filter((el) => !el.closest('[inert]') && !el.closest('[data-bw-lock-ok], [data-bw-lock-screen], [data-bw-lock-rep], #bw-splash'))
      .map((el) => el.getAttribute('aria-label') || el.textContent || el.tagName),
  );

test.describe('the lock in Live', () => {
  test.use({ autoOpen: false });

  test('@smoke a minute without a touch: Locked, the music goes on as it was, the rest asks to unlock', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await liveTransport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();
    await app.settle();
    const second = await song(app);
    await expect(app.page.locator('[data-live-locked]')).toHaveCount(0);

    await idle(app);
    await expect(sign(app)).toBeVisible();
    await expect(lockScreen(app)).toHaveCount(0);
    expect(await song(app)).toBe(second);
    expect(await beyond(app)).toEqual([]);
    await app.check('Live, locked');

    // Skipping and the setlist stay.
    await liveTransport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();
    await app.settle();
    const third = await song(app);
    expect(third).not.toBe(second);

    await exitLive(app);
    await expect(lockScreen(app)).toBeVisible();
    await expect(lockScreen(app).getByRole('heading')).toHaveText(app.t('BandWith is locked'));
    expect(await beyond(app)).toEqual([]);
    await app.check('BandWith is locked');
    await say(app, 'Back to Live').click();
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(live(app)).toBeVisible();
    expect(await song(app)).toBe(third);
    await expect(sign(app)).toBeVisible();
  });

  test('a check that is cancelled or fails opens nothing; the real one opens what was asked for', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await openLive(app);
    await idle(app);
    await exitLive(app);
    await say(app, 'Unlock').click();
    await expect(lockScreen(app)).toBeVisible();
    await set(app, { result: 'failed' });
    await say(app, 'Unlock').click();
    await expect(lockScreen(app).getByRole('alert')).toBeVisible();
    await set(app, { result: 'ok' });
    await say(app, 'Unlock').click();
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(0);
    await expect(app.page.locator('[data-bw-walled]')).toHaveCount(0);
    await expect(app.page.locator('[inert][data-bw-walled]')).toHaveCount(0);
  });

  test('@smoke Back never goes past Live', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await idle(app);
    await systemBack(app);
    await expect(lockScreen(app)).toBeVisible();
    await systemBack(app);
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(live(app)).toBeVisible();
    // The browser's own Back: the lock screen again, never the gig under Live.
    await app.page.goBack().catch(() => {});
    await app.settle();
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(1);
    await expect(lockScreen(app).or(live(app)).filter({ visible: true }).first()).toBeVisible();
    expect(await beyond(app)).toEqual([]);
  });

  test('a notification tapped waits behind the lock, and opens after the unlock', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await openLive(app);
    await idle(app);
    await app.page.evaluate(() => void window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } })));
    await expect(lockScreen(app)).toBeVisible();
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(1);
    expect(await beyond(app)).toEqual([]);
    await set(app, { result: 'ok' });
    await say(app, 'Unlock').click();
    // Unlocked, the notification goes on as ever: Live asks before it leaves.
    await expect(app.page.locator('[data-bw-walled], [data-bw-lock-screen]')).toHaveCount(0);
    await say(app, 'Leave').click();
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(0);
  });

  test('@smoke the repertoire: to read and to play, nothing of anybody’s own and nothing to change', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await idle(app);
    const row = app.page.locator('[data-all-songs]').filter({ visible: true }).first();
    if (!(await row.count())) await openSetlistView(app);
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await expect(rep(app)).toBeVisible();
    await expect(rep(app).locator('[data-locked-song]').first()).toBeVisible();
    await expect(rep(app).getByText(app.t('My songs'))).toHaveCount(0);
    await app.check('the repertoire, locked');
    const first = rep(app).locator('[data-locked-song]').first();
    await first.click();
    const page = rep(app).locator('[data-locked-song-page]');
    await expect(page).toBeVisible();
    for (const name of ['Edit', 'Edit song', 'Options', 'My notes', 'Files', 'Add note', 'Share']) {
      await expect(rep(app).getByRole('button', { name: app.t(name), exact: true })).toHaveCount(0);
    }
    await expect(rep(app).locator('a[href], input[type="file"]')).toHaveCount(0);
    expect(await beyond(app)).toEqual([]);
    await app.check('a song of the repertoire, locked');
    // Back: the song, then the list, then Live.
    while (await rep(app).count()) await systemBack(app);
    await expect(live(app)).toBeVisible();
    await expect(sign(app)).toBeVisible();
  });

  test('@smoke the app closed or reloaded: still locked, back in Live', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await openLive(app);
    await app.page.reload();
    await app.settle();
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(1, { timeout: 30_000 });
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(sign(app)).toBeVisible({ timeout: 30_000 });
    expect(await beyond(app)).toEqual([]);
    // Opened from outside at another page: the same.
    await app.page.goto('/?tab=settings');
    await app.settle();
    await expect(sign(app)).toBeVisible({ timeout: 30_000 });
    expect(await beyond(app)).toEqual([]);
  });

  test('the minute is counted by itself', async ({ app }) => {
    test.slow();
    await device(app, { idleMs: 4_000 });
    await openLive(app);
    await expect(sign(app)).toBeVisible({ timeout: 15_000 });
  });

  test('a device with no code set is never locked, and nothing says it is', async ({ app }) => {
    test.slow();
    await device(app, { canCheck: false });
    await openLive(app);
    await idle(app);
    await expect(app.page.locator('[data-live-locked], [data-bw-walled], [data-bw-lock-screen]')).toHaveCount(0);
    await exitLive(app);
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(0);
  });

  test('@smoke @desktop a browser or a computer has no lock and no invite', async ({ app }) => {
    test.slow();
    await openLive(app);
    await app.page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
    await expect(app.page.locator('[data-live-locked], [data-bw-walled], [data-bw-lock-screen], [data-lock-offer], [data-all-songs]')).toHaveCount(0);
  });

  for (const platform of ['ios', 'android'] as const) {
    test(`the invite to lock the rest of the device, once (${platform})`, async ({ app }) => {
      test.slow();
      await device(app, { platform });
      await openLive(app);
      const offer = app.page.locator('[data-lock-offer]').filter({ visible: true }).first();
      await expect(offer).toBeVisible();
      await app.check(`the invite (${platform})`);
      await offer.getByRole('button', { name: app.t('How'), exact: true }).click();
      const steps = app.page.getByRole('dialog').filter({ hasText: platform === 'ios' ? 'Guided Access' : 'App pinning' }).last();
      await expect(steps).toBeVisible();
      await app.settle();
      await app.check(`the steps (${platform})`);
      await say(app, 'Done').click();
      await expect(app.page.locator('[data-lock-offer]')).toHaveCount(0);
      await exitLive(app);
      await intoLive(app);
      await app.settle();
      await expect(app.page.locator('[data-lock-offer]')).toHaveCount(0);
    });
  }
});
