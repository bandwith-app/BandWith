import { test, expect, fakeDate, DB_KEY, DEMO_USER_ID, type App } from '../fixtures';
import { openEvent, SEED, intoLive, systemBack } from '../support/flows';
import { stageName, exitLive, liveTransport, songOnScreen, openSetlistView, expectPlaying, PLAY } from '../support/live';
import { liveOptions } from '../support/flows';
import { openLiveOn, member, big, state } from '../support/liveBand';
import { largeText, cutText } from '../support/largeText';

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

/** The system check: whatever is open in Live when it locks stays reachable, and nothing typed is lost. */
test.describe('the lock in Live, with its panels open', () => {
  test.use({ autoOpen: false });

  const withWords = async (app: App) => {
    await app.open();
    await app.editDb((db) => {
      for (const s of db.songs as Record<string, unknown>[]) {
        if (s.title === 'Superstition') s.lyrics = '[Verse]\nLanterns in the rain\nPaper boats go by';
      }
    });
    await app.page.evaluate(() => localStorage.setItem('bw-my-notes-info-seen', '1'));
    await openEvent(app, TITLE);
    await intoLive(app);
    await expect(app.page.locator('[data-bw-live-root]')).toBeAttached();
    await app.settle();
  };
  const options = async (app: App) => {
    await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    await app.settle();
  };
  const note = (app: App) => app.page.getByRole('dialog').filter({ has: app.page.locator('textarea') }).last();
  const writeNote = async (app: App) => {
    await options(app);
    await say(app, 'Add note').click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Whole song'), exact: true }).filter({ visible: true }).last().click();
    await note(app).locator('textarea').fill('Softer on the second verse');
    await app.settle();
  };
  const reachable = async (app: App, what: ReturnType<typeof note>) => {
    await expect(what).toBeVisible();
    expect(await what.evaluate((el) => !!el.closest('[inert]'))).toBe(false);
  };

  test('@smoke a half-written note stays, can be finished, and nothing typed is lost', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await withWords(app);
    await writeNote(app);
    await idle(app);
    await reachable(app, note(app));
    expect(await beyond(app)).toEqual([]);
    // A notification: the lock screen over it, and back to the same words.
    await app.page.evaluate(() => void window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } })));
    await expect(lockScreen(app)).toBeVisible();
    await say(app, 'Back to Live').click();
    await reachable(app, note(app));
    await expect(note(app).locator('textarea')).toHaveValue('Softer on the second verse');
    // What would reach the band waits for the unlock.
    await note(app).getByRole('button', { name: app.t('Suggest to the band'), exact: true }).click();
    await expect(lockScreen(app)).toBeVisible();
    await say(app, 'Back to Live').click();
    await expect(note(app).locator('textarea')).toHaveValue('Softer on the second verse');
    // Writing a note waits for the unlock too: the words stay.
    await note(app).getByRole('button', { name: app.t('Save note'), exact: true }).click();
    await expect(lockScreen(app)).toBeVisible();
    await set(app, { result: 'ok', idleMs: 600_000 });
    await say(app, 'Unlock').click();
    await expect(app.page.locator('textarea')).toHaveCount(0);
    const saved = app.page.getByText('Softer on the second verse').filter({ visible: true }).first();
    await expect(saved).toBeVisible();
    // Deleted by mistake: Undo is there to be pressed.
    await saved.click();
    await note(app).getByRole('button', { name: app.t('Delete note'), exact: true }).click();
    const undo = app.page.locator('[data-testid="undo-delete-toast"]').getByRole('button', { name: app.t('Undo'), exact: true });
    await undo.click();
    await expect(saved).toBeVisible();
  });

  test('the steps for the rest of the device stay open through the lock, and Back closes only them', async ({ app }) => {
    test.slow();
    await device(app);
    await withWords(app);
    const how = app.page.locator('[data-lock-offer]').filter({ visible: true }).getByRole('button', { name: app.t('How'), exact: true }).first();
    test.skip(!(await how.count()), 'no room for the invite on this posture');
    // By keyboard: focus must come back to the button that opened it.
    await how.focus();
    await app.page.keyboard.press('Enter');
    const steps = app.page.getByRole('dialog').filter({ hasText: /Guided Access|App pinning/ }).last();
    await idle(app);
    await reachable(app, steps);
    await systemBack(app);
    await expect(steps).toBeHidden();
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(how).toBeFocused();
  });

  test('@smoke no file is picked from the device while locked', async ({ app }) => {
    test.slow();
    await device(app);
    await withWords(app);
    let pickers = 0;
    app.page.on('filechooser', () => pickers++);
    await idle(app);
    await options(app);
    if (!(await say(app, 'Add file').count())) await app.page.getByRole('switch', { name: app.t('My notes'), exact: true }).filter({ visible: true }).last().click();
    await say(app, 'Add file').click();
    await expect(lockScreen(app)).toBeVisible();
    expect(pickers).toBe(0);
  });

  test('Options and the count-in stay open when it locks; Back closes one step, never Live', async ({ app }) => {
    test.slow();
    await device(app);
    await withWords(app);
    await options(app);
    const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('Options')) }).last();
    await idle(app);
    await reachable(app, sheet);
    await systemBack(app);
    await expect(sheet).toBeHidden();
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(live(app)).toBeVisible();
    await options(app);
    await say(app, 'Count-in').click();
    const count = app.page.locator('.bw-countin-sheet');
    await reachable(app, count);
    await systemBack(app);
    await expect(count).toHaveCount(0);
    await expect(live(app)).toBeVisible();
  });

  test('@smoke the words do not move when it locks', async ({ app }) => {
    test.slow();
    await device(app);
    await withWords(app);
    // The invite answered: it is not there to move them.
    const close = app.page.locator('[data-lock-offer]').filter({ visible: true }).getByRole('button', { name: app.t('Close'), exact: true });
    if (await close.count()) await close.first().click({ trial: false }).catch(() => {});
    await app.settle();
    const line = app.page.getByText('Lanterns in the rain').filter({ visible: true }).last();
    const before = await line.boundingBox();
    await idle(app);
    await expect(sign(app)).toBeVisible();
    await app.settle();
    expect(await line.boundingBox()).toEqual(before);
  });

  test('a song counted in goes on playing through the lock', async ({ app }) => {
    test.slow();
    await device(app);
    await withWords(app);
    await app.page.getByRole('button', { name: app.t(PLAY), exact: true }).filter({ visible: true }).last().click();
    await idle(app);
    await expect(lockScreen(app)).toHaveCount(0);
    await expectPlaying(app);
    await expect(sign(app)).toBeVisible();
    expect(await beyond(app)).toEqual([]);
  });

  test('@smoke the way to the phone’s settings in Live waits for the unlock', async ({ app }) => {
    test.slow();
    await device(app);
    await app.page.addInitScript(() => {
      (window as unknown as { __bwQuiet: unknown }).__bwQuiet = { device: 'android', state: { supported: true, granted: false } };
    });
    await withWords(app);
    const close = app.page.locator('[data-lock-offer]').filter({ visible: true }).getByRole('button', { name: app.t('Close'), exact: true });
    if (await close.count()) await close.first().click();
    const way = app.page.locator('[data-quiet-live] button').filter({ visible: true }).first();
    test.skip(!(await way.count()), 'no row on this posture');
    await idle(app);
    await way.click();
    await expect(lockScreen(app)).toBeVisible();
  });

  test('left unlocked and opened again: no lock', async ({ app }) => {
    test.slow();
    await device(app);
    await withWords(app);
    await exitLive(app);
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(0);
    await intoLive(app);
    await app.settle();
    await expect(app.page.locator('[data-live-locked], [data-bw-walled], [data-bw-lock-screen]')).toHaveCount(0);
  });

  test('@smoke the repertoire keeps the place: Back from the lock screen, and from a song', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await withWords(app);
    await idle(app);
    const row = app.page.locator('[data-all-songs]').filter({ visible: true }).first();
    if (!(await row.count())) await openSetlistView(app);
    await row.scrollIntoViewIfNeeded();
    await row.click();
    const songs = rep(app).locator('[data-locked-song]');
    await expect(songs.first()).toBeVisible();
    await songs.nth(14).scrollIntoViewIfNeeded();
    const at = await songs.nth(14).boundingBox();
    const row14 = (await songs.nth(14).innerText()).toLowerCase();
    await songs.nth(14).click();
    const page = rep(app).locator('[data-locked-song-page] h2');
    const name = (await page.innerText()).trim();
    expect(row14).toContain(name.toLowerCase());
    await app.page.evaluate(() => void window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } })));
    await expect(lockScreen(app)).toBeVisible();
    await systemBack(app);
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(page).toHaveText(name, { ignoreCase: true, useInnerText: true });
    // On one page at a time, Back returns to the same row in the same place.
    const back = rep(app).getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true });
    if (await back.count()) {
      await back.first().click();
      expect(await songs.nth(14).boundingBox()).toEqual(at);
    }
    await rep(app).getByRole('searchbox').fill('zzzz');
    await expect(rep(app).getByRole('button', { name: app.t('Clear'), exact: true })).toBeVisible();
  });
});

/** The app closed during a night and opened later: the lock stays, Live comes back only while that night is still now. */
test.describe('the lock in Live, the app opened again later', () => {
  test.use({ autoOpen: false });
  const HOUR = 3_600_000;
  const RECORD = 'bw-live-lock-v1';

  /** Every load from now on lives `ll-shift` ms after the test's own moment. */
  const canTravel = (app: App) =>
    app.page.addInitScript(
      `{ const by = Number(localStorage.getItem('ll-shift') || 0); if (by) { delete globalThis.__bwFakeDate; (${fakeDate.toString()})(by); } }`,
    );
  /** The app is closed and opened again `hours` later. `touched`: somebody was still touching it until just now. */
  const later = async (app: App, hours: number, touched = false, changed?: 'deleted' | 'called off' | 'no longer mine') => {
    // Changed by somebody else while the app was closed (editDb waits for Home, which the lock keeps away).
    if (changed) {
      const db = await app.readDb();
      const events = db.events as Record<string, unknown>[];
      const e = events.find((x) => x.title === TITLE)!;
      if (changed === 'deleted') events.splice(events.indexOf(e), 1);
      if (changed === 'called off') e.status = 'cancelled';
      if (changed === 'no longer mine') {
        const members = db as unknown as Record<string, Record<string, unknown>[]>;
        members.event_members = members.event_members.filter((m) => m.event_id !== e.id);
        for (const m of members.band_members) if (m.band_id === e.band_id && m.role === 'admin') m.role = 'member';
      }
      await app.page.evaluate(
        ({ k, v }) => {
          localStorage.setItem(k, v);
          const write = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) { if (key !== k) write.call(this, key, value); };
        },
        { k: DB_KEY, v: JSON.stringify(db) },
      );
    }
    await app.page.evaluate(
      ({ ms, key, touched }) => {
        localStorage.setItem('ll-shift', String(ms));
        if (!touched) return;
        const kept = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(key, JSON.stringify({ ...kept, at: Date.now() + ms }));
      },
      { ms: hours * HOUR, key: RECORD, touched },
    );
    await app.page.reload();
    await expect(lockScreen(app).or(live(app)).first()).toBeAttached({ timeout: 20_000 });
  };
  const lockedIn = async (app: App, title: string) => {
    await device(app);
    await canTravel(app);
    await app.open();
    await openEvent(app, title);
    await intoLive(app);
    await expect(live(app)).toBeAttached();
    await app.settle();
    await idle(app);
    await expect(sign(app)).toBeVisible();
  };
  const unlockAlone = async (app: App) => {
    await expect(lockScreen(app)).toBeVisible();
    await expect(lockScreen(app).getByRole('button', { name: app.t('Back to Live'), exact: true })).toHaveCount(0, { timeout: 25_000 });
    await expect(app.page.locator('[data-bw-live-root]')).toHaveCount(0);
    await say(app, 'Unlock').click();
    await expect(lockScreen(app)).toHaveCount(0);
    await expect(app.page.locator('[data-bw-walled], [data-live-locked], [data-bw-live-root]')).toHaveCount(0);
    await expect(app.page.getByRole('dialog').filter({ visible: true })).toHaveCount(0);
  };
  const comesBack = async (app: App) => {
    await expect(live(app)).toBeVisible({ timeout: 25_000 });
    await expect(sign(app)).toBeVisible();
  };

  test('@smoke the same evening: Live comes back by itself, locked', async ({ app }) => {
    test.slow();
    await lockedIn(app, TITLE);
    await later(app, 3);
    await comesBack(app);
  });

  test('@smoke the next afternoon: locked, Unlock alone, then Home', async ({ app }) => {
    test.slow();
    await lockedIn(app, TITLE);
    await later(app, 30);
    await unlockAlone(app);
  });

  test('after midnight the gig is over, however recent the last touch', async ({ app }) => {
    test.slow();
    await lockedIn(app, TITLE);
    await later(app, 40, true);
    await unlockAlone(app);
  });

  test('a rehearsal over after midnight does not come back either', async ({ app }) => {
    test.slow();
    await lockedIn(app, SEED.rehearsalTomorrow);
    await later(app, 68, true);
    await unlockAlone(app);
  });

  test('untouched for many hours, even the same day', async ({ app }) => {
    test.slow();
    await lockedIn(app, TITLE);
    await later(app, 7);
    await unlockAlone(app);
  });

  for (const gone of ['deleted', 'called off', 'no longer mine'] as const) {
    test(`a gig ${gone} meanwhile: Unlock alone once it is known`, async ({ app }) => {
      test.slow();
      await lockedIn(app, TITLE);
      // The server answers after Live is back from the phone's kept lists (as on a slow signal).
      await app.page.addInitScript(() => {
        if (localStorage.getItem('ll-shift')) (window as unknown as { __bwDemoReads: unknown }).__bwDemoReads = Object.fromEntries(['events', 'event_members', 'band_members', 'bands'].map((t) => [t, 'slow']));
      });
      await later(app, 1, false, gone);
      await unlockAlone(app);
    });
  }

  test('a repeating rehearsal comes back on the date that was played', async ({ app }) => {
    test.slow();
    await device(app);
    await canTravel(app);
    await app.open();
    let id = '';
    let second = '';
    await app.editDb((db) => {
      const e = (db.events as Record<string, any>[]).find((x) => x.title === SEED.rehearsalTomorrow)!;
      Object.assign(e, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
      id = e.id;
      const next = new Date(`${String(e.event_date).slice(0, 10)}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 7);
      second = next.toISOString().slice(0, 10);
    });
    await app.settle();
    // The second date of the series, gone live.
    await app.page.evaluate(({ eventId, date }) => void window.dispatchEvent(new CustomEvent('bw:reopen-live', { detail: { eventId, date } })), { eventId: id, date: second });
    await expect(live(app)).toBeVisible({ timeout: 20_000 });
    await app.settle();
    const played = () => app.page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').date as string, RECORD);
    expect(await played()).toBe(second);
    await idle(app);
    await later(app, 1);
    await comesBack(app);
    await app.settle();
    expect(await played()).toBe(second);
  });

  test('asked for one date with the page of another open, Live is of the date asked', async ({ app }) => {
    test.slow();
    await device(app);
    await app.open();
    let id = '';
    let second = '';
    await app.editDb((db) => {
      const e = (db.events as Record<string, any>[]).find((x) => x.title === SEED.rehearsalTomorrow)!;
      Object.assign(e, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
      id = e.id;
      const next = new Date(`${String(e.event_date).slice(0, 10)}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 7);
      second = next.toISOString().slice(0, 10);
    });
    await openEvent(app, SEED.rehearsalTomorrow);
    await app.settle();
    await app.page.evaluate(({ eventId, date }) => void window.dispatchEvent(new CustomEvent('bw:reopen-live', { detail: { eventId, date } })), { eventId: id, date: second });
    await expect(live(app)).toBeVisible({ timeout: 20_000 });
    await app.settle();
    expect(await app.page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}').date as string, RECORD)).toBe(second);
  });
});

/** The rest of the system check: what else can be open or happening when it locks, and the ways a screen can differ. */
test.describe('the lock in Live, whatever is going on', () => {
  test.use({ autoOpen: false });

  const toRepertoire = async (app: App) => {
    const row = app.page.locator('[data-all-songs]').filter({ visible: true }).first();
    if (!(await row.count())) await openSetlistView(app);
    await row.click();
    await expect(rep(app).locator('[data-locked-song]').first()).toBeVisible();
    await app.settle();
  };
  const turned = async (app: App) => {
    const v = app.page.viewportSize()!;
    await app.page.setViewportSize({ width: v.height, height: v.width });
    await app.settle();
  };

  test('@smoke the setlist and the key, open at the moment it locks, stay', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await openSetlistView(app);
    await idle(app);
    await expect(app.page.locator('[data-all-songs]').filter({ visible: true }).first()).toBeVisible();
    await expect(lockScreen(app)).toHaveCount(0);
    expect(await beyond(app)).toEqual([]);
    await systemBack(app);
    await expect(live(app)).toBeVisible();
    await expect(lockScreen(app)).toHaveCount(0);

    await set(app, { idleMs: 600_000 });
    await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('Options')) }).last();
    await idle(app);
    const up = sheet.getByRole('button', { name: app.t('Up a semitone'), exact: true });
    if (await up.count()) {
      const before = await sheet.innerText();
      await up.click();
      await expect.poll(() => sheet.innerText()).not.toBe(before);
    }
    await expect(sheet).toBeVisible();
    await expect(lockScreen(app)).toHaveCount(0);
  });

  test('turning the device keeps what is open, locked or not', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await openLive(app);
    await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(app.t('Options')) }).last();
    await idle(app);
    await turned(app);
    await expect(sheet).toBeVisible();
    expect(await beyond(app)).toEqual([]);
    await systemBack(app);
    await toRepertoire(app);
    const second = rep(app).locator('[data-locked-song]').nth(1);
    await second.click();
    const title = rep(app).locator('[data-locked-song-page] h2').filter({ visible: true }).first();
    const name = await title.innerText();
    await turned(app);
    await expect(title).toHaveText(name, { ignoreCase: true, useInnerText: true });
    expect(await beyond(app)).toEqual([]);
    await app.check('the repertoire, turned');
    await app.page.evaluate(() => void window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } })));
    await turned(app);
    await expect(lockScreen(app)).toBeVisible();
    await say(app, 'Back to Live').click();
    await expect(live(app)).toBeVisible();
  });

  test('with no signal the lock, the repertoire and the way back all work', async ({ app, context }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await openLive(app);
    // On a phone the pages come with the app; a browser has to have read this one once.
    await set(app, { idleMs: 600_000 });
    await idle(app);
    await toRepertoire(app);
    await systemBack(app);
    await expect(rep(app)).toHaveCount(0);
    await set(app, { idleMs: 1 });
    await context.setOffline(true);
    await idle(app);
    await toRepertoire(app);
    await rep(app).locator('[data-locked-song]').nth(1).click();
    await expect(rep(app).locator('[data-locked-song-page]').filter({ visible: true }).first()).toBeVisible();
    await app.page.evaluate(() => void window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'home' } })));
    await say(app, 'Unlock').click();
    await expect(lockScreen(app)).toBeVisible();
    await say(app, 'Back to Live').click();
    await expect(live(app)).toBeVisible();
    await context.setOffline(false);
  });

  test('a member’s song started by the leader plays through the lock', async ({ app }) => {
    test.slow();
    await openLiveOn(app, TITLE);
    const lead = app.page;
    await state(lead, 'play');
    // The other phone alone has the lock: two windows of one browser share what a phone keeps to itself.
    await lead.context().addInitScript(() => {
      (window as unknown as { __bwLockDevice: unknown }).__bwLockDevice = { platform: 'ios', idleMs: 600_000, result: 'ok' };
    });
    const page = await member(app, TITLE);
    await state(page, 'following');
    const theirs = { ...app, page } as App;
    await idle(theirs);
    await expect(sign(theirs)).toBeVisible();
    await lead.bringToFront();
    await big(lead).click();
    await state(lead, 'going');
    await page.bringToFront();
    await expect(page.locator('[data-line][data-follow-now]').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
    await expect(lockScreen(theirs)).toHaveCount(0);
    await expect(sign(theirs)).toBeVisible();
    await page.close();
  });

  test('@smoke a note of mine is read while locked, and changing it asks for the unlock', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled', idleMs: 600_000 });
    await openLive(app);
    await app.page.evaluate(() => localStorage.setItem('bw-my-notes-info-seen', '1'));
    await liveOptions(app, app.page.locator('[data-bw-stage]')).click();
    await say(app, 'Add note').click();
    await app.settle();
    await app.page.getByRole('button', { name: app.t('Whole song'), exact: true }).filter({ visible: true }).last().click();
    const sheet = app.page.getByRole('dialog').filter({ has: app.page.locator('textarea') }).last();
    await sheet.locator('textarea').fill('Softer here');
    await sheet.getByRole('button', { name: app.t('Save note'), exact: true }).click();
    const mine = app.page.locator('[data-my-note]').filter({ visible: true }).first();
    await expect(mine).toBeVisible();
    await set(app, { idleMs: 1 });
    await idle(app);
    await expect(mine).toContainText('Softer here');
    await mine.click();
    await expect(lockScreen(app)).toBeVisible();
    await expect(app.page.locator('textarea')).toHaveCount(0);
  });

  test('a pedal pressed with the repertoire open brings the song back', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await idle(app);
    await toRepertoire(app);
    await rep(app).locator('[data-locked-song]').nth(1).click();
    await app.page.keyboard.press('PageDown');
    await expect(rep(app)).toHaveCount(0);
    await expect(live(app)).toBeVisible();
    await expect(sign(app)).toBeVisible();
  });

  test('@smoke the leader presses Play while a member reads in the repertoire: Live is back by itself', async ({ app }) => {
    test.slow();
    await openLiveOn(app, TITLE);
    const lead = app.page;
    await state(lead, 'play');
    await lead.context().addInitScript(() => {
      (window as unknown as { __bwLockDevice: unknown }).__bwLockDevice = { platform: 'ios', idleMs: 600_000, result: 'ok' };
    });
    const page = await member(app, TITLE);
    await state(page, 'following');
    const theirs = { ...app, page, settle: app.settle } as App;
    await idle(theirs);
    await toRepertoire(theirs);
    await rep(theirs).locator('[data-locked-song]').nth(1).click();
    // Left alone for a while: a repertoire just touched stays, and says the band is playing.
    await page.waitForTimeout(5_500);
    await lead.bringToFront();
    await big(lead).click();
    await state(lead, 'going');
    await page.bringToFront();
    await expect(rep(theirs)).toHaveCount(0, { timeout: 20_000 });
    await expect(page.locator('[data-line][data-follow-now]').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
    await page.close();
  });

  for (const lang of ['de', 'en'] as const) {
    test.describe(lang === 'de' ? 'in German, with larger text' : 'on a light theme', () => {
      test.use({ lang });
      test('every page of the lock fits', async ({ app }, info) => {
        test.slow();
        if (lang === 'en') await app.page.emulateMedia({ colorScheme: 'light' });
        await device(app, { result: 'cancelled' });
        await openLive(app);
        if (lang === 'de') await largeText(app, 1.3);
        const shot = (name: string) => app.page.screenshot({ path: `${process.env.BW_LOCK_SHOTS ?? info.outputDir}/${lang === 'de' ? 'de-large' : 'light'}-${name}-${info.project.name}.png` });
        await idle(app);
        await shot('live');
        await app.check('Live, locked');
        await exitLive(app);
        await expect(lockScreen(app)).toBeVisible();
        await shot('locked');
        await app.check('BandWith is locked');
        expect(await cutText(lockScreen(app))).toEqual([]);
        await say(app, 'Back to Live').click();
        await toRepertoire(app);
        await shot('repertoire');
        await app.check('the repertoire');
        expect(await cutText(rep(app))).toEqual([]);
      });
    });
  }
});

test.describe('the lock in Live, the setlist', () => {
  test.use({ autoOpen: false });

  const order = async (app: App) => {
    const db = await app.readDb();
    return (db.setlist_songs as { id: string; position: number; set_number: number }[]).slice().sort((a, b) => a.id.localeCompare(b.id)).map((r) => `${r.set_number}.${r.position}`).join(' ');
  };
  const rows = (app: App) => app.page.getByRole('list', { name: app.t('Setlist') }).filter({ visible: true }).first().locator(':scope > li');
  const named = async (app: App) => (await rows(app).allInnerTexts()).join('|');

  test('@smoke the order of the setlist asks to unlock, however it is changed', async ({ app }) => {
    test.slow();
    await device(app, { result: 'cancelled' });
    await openLive(app);
    await openSetlistView(app);
    await idle(app);
    const [kept, seen] = [await order(app), await named(app)];
    const grips = app.page.locator('[data-bw-stage] button[aria-label^="' + app.t('Reorder {title}', { title: '' }).trim() + '"]').filter({ visible: true });
    for (const road of ['keys', 'drag'] as const) {
      if (road === 'keys') {
        await grips.first().focus();
        await app.page.keyboard.press('ArrowDown');
      } else {
        const [from, to] = [(await grips.nth(0).boundingBox())!, (await grips.nth(2).boundingBox())!];
        await app.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
        await app.page.mouse.down();
        for (let i = 1; i <= 12; i++) {
          await app.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + ((to.y + 8 - from.y) * i) / 12);
          await app.page.waitForTimeout(40);
        }
        await app.page.mouse.up();
      }
      await expect(lockScreen(app), `asked after the ${road}`).toBeVisible();
      // Refused: the row is back where it was, and nothing is saved.
      await say(app, 'Unlock').click();
      await say(app, 'Back to Live').click();
      await app.page.waitForTimeout(2_000);
      expect(await named(app)).toBe(seen);
      expect(await order(app)).toBe(kept);
    }
    // Allowed: the move asked for is made.
    await set(app, { result: 'ok' });
    await grips.first().focus();
    await app.page.keyboard.press('ArrowDown');
    await say(app, 'Unlock').click();
    await expect.poll(() => order(app)).not.toBe(kept);
  });

  test('@smoke the keys of the night are the same in Live, locked in the repertoire, and in the unlocked app', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await openSetlistView(app);
    await idle(app);
    const moved = (where: ReturnType<typeof rows>) =>
      where.evaluateAll((all) => all.flatMap((el) => [...el.querySelectorAll('[data-moved]')].map((k) => `${el.textContent!.match(/September|Valerie|Superstition/)?.[0]} ${k.querySelector('[aria-hidden]')!.textContent}`)));
    const inLive = await moved(rows(app));
    expect(inLive).toHaveLength(2);
    await app.page.locator('[data-all-songs]').filter({ visible: true }).first().click();
    // Just drawn, the tabs may still be settling under the first tap.
    const setlists = rep(app).getByRole('tab', { name: new RegExp(app.t('Setlists')) });
    await expect(async () => {
      await setlists.click();
      await expect(setlists).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 });
    }).toPass();
    await rep(app).getByRole('button', { name: /Rooftop set/ }).click();
    const locked = rep(app).locator('[data-locked-song]');
    expect(await moved(locked)).toEqual(inLive);
    await app.page.screenshot({ path: `${process.env.BW_LOCK_SHOTS ?? '/tmp'}/rep-setlist-${test.info().project.name}.png` }).catch(() => undefined);
    for (const key of inLive) {
      const [title, ...tag] = key.split(' ');
      await locked.filter({ hasText: title }).click();
      const head = rep(app).locator('[data-locked-song-page] header [data-moved] > [aria-hidden]');
      await expect(head).toHaveText(tag.join(' '));
      await app.page.screenshot({ path: `${process.env.BW_LOCK_SHOTS ?? '/tmp'}/rep-song-${title}-${test.info().project.name}.png` }).catch(() => undefined);
      const back = rep(app).locator('[data-locked-song-page]').getByRole('button', { name: app.t('Back'), exact: true });
      if (await back.count()) await back.click();
    }
  });
});

test.describe('the lock in Live, what was not saved and the signs over the words', () => {
  test.use({ autoOpen: false });
  const shot = (app: App, name: string) =>
    app.page.screenshot({ path: `${process.env.BW_LOCK_SHOTS ?? '/tmp'}/${name}-${test.info().project.name}.png` }).catch(() => undefined);

  test('@smoke the changes not saved ask to unlock, and an open list goes when the lock comes', async ({ app }) => {
    await device(app, { result: 'cancelled' });
    await openLive(app);
    await app.page.evaluate((me) => {
      const kept = { kind: 'note', id: 'n-refused', songId: 's1', anchor: { type: 'song' }, body: 'Fee is 300 tonight', isNew: true, why: 'refused', at: new Date().toISOString() };
      localStorage.setItem(`bw:live_refused:${me}`, JSON.stringify([kept]));
      window.dispatchEvent(new CustomEvent('bw:live-refused', { detail: { userId: me } }));
    }, DEMO_USER_ID);
    await openSetlistView(app);
    const tag = live(app).getByRole('button', { name: app.t('1 change wasn’t saved') }).filter({ visible: true });
    const list = app.page.getByRole('dialog', { name: app.t('Not saved') });
    await tag.click();
    await expect(list).toContainText('Fee is 300 tonight');
    await idle(app);
    await expect(list).toBeHidden();
    await shot(app, 'notsaved-locked-live');
    await tag.click();
    await expect(lockScreen(app)).toBeVisible();
    await expect(app.page.getByText('Fee is 300 tonight')).toBeHidden();
    await shot(app, 'notsaved-asks');
    await set(app, { result: 'ok' });
    await say(app, 'Unlock').click();
    await expect(list).toContainText('Fee is 300 tonight');
  });

  test('@smoke a band’s sign stands clear of the words at the phone’s largest text, in the locked repertoire', async ({ app }) => {
    test.slow();
    await device(app);
    await openLive(app);
    await openSetlistView(app);
    await idle(app);
    await app.page.locator('[data-all-songs]').filter({ visible: true }).first().click();
    await rep(app).getByRole('button', { name: /Last Train to Bay Ridge/ }).first().click();
    const page = rep(app).locator('[data-locked-song-page]');
    await expect(page.locator('[data-cue]', { hasText: 'Soft' })).toBeVisible();
    await largeText(app, 2);
    await app.settle();
    await shot(app, 'soft-200');
    expect((await cutText(page)).filter((x) => /Soft|Drums out|Stop/.test(x))).toEqual([]);
  });
});

test.describe('Live’s lyrics at the phone’s largest text', () => {
  test.use({ autoOpen: false });

  test('@smoke a band’s sign stands clear of the words in Live', async ({ app }) => {
    test.slow();
    await openLive(app);
    await openSetlistView(app);
    await live(app).getByText('Last Train to Bay Ridge').filter({ visible: true }).first().click();
    const toSong = live(app).getByRole('button', { name: app.t('Song'), exact: true }).or(live(app).getByRole('tab', { name: app.t('Song'), exact: true })).or(live(app).getByRole('radio', { name: app.t('Song'), exact: true })).filter({ visible: true });
    if (await toSong.count()) await toSong.first().click();
    const sign = live(app).locator('[data-cue]', { hasText: 'Soft' }).filter({ visible: true }).first();
    await expect(sign).toBeVisible();
    await largeText(app, 2);
    await app.settle();
    await app.page.screenshot({ path: `${process.env.BW_LOCK_SHOTS ?? '/tmp'}/soft-live-200-${test.info().project.name}.png` }).catch(() => undefined);
    expect((await cutText(live(app))).filter((x) => /^over.*(Soft|Drums out|Stop)/.test(x))).toEqual([]);
  });
});
