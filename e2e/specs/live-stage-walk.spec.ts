import { test, expect, type App } from '../fixtures';
import { eventDetail, isWide, liveControl, openEvent, SEED } from '../support/flows';
import { savedSetlistButton, showGigSetlist } from '../support/event';
import { big, member, openLiveOn, state, transport } from '../support/liveBand';
import { expectSong, liveDialog, openSetlistView, songName, songOnScreen } from '../support/live';
import { largeText } from '../support/largeText';
import { widerFont } from '../support/widerFont';

/**
 * What went wrong on stage in the walk of Dec 27: a song touched by mistake moved the whole band with no way
 * back, Live opened on a setlist that was not the one on the page, and nothing said where a set ends.
 */
/** What the song's name says to a screen reader, in every layout: "05/11 … Last of set 1. Next: …". */
const strip = (app: App) => songName(app.page);
const next = (app: App) => transport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click();

test('Next by mistake while the song plays: Undo puts the whole band back, and the song goes on', async ({ app }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  const first = (await songOnScreen(app.page).innerText()).trim();
  await big(app.page).click();
  await expect(app.page.locator('[data-line="1:0"][data-follow-now]').first()).toBeAttached({ timeout: 25_000 });
  // A tap moves nothing while the song plays; only a hold does, and even that can be taken back.
  await next(app);
  await expectSong(app.page, first);
  await transport(app.page).getByRole('button', { name: app.t('Next song'), exact: true }).click({ delay: 700 });
  // It is offered for 3 seconds: nothing is waited for in between.
  await app.page.locator('[data-swipe-undo]').filter({ visible: true }).first().click();
  await expectSong(app.page, first);
  await expectSong(other, first);
  // Running still, further on: not from the top.
  await state(app.page, 'going');
  await expect(app.page.locator('[data-line^="1:"][data-follow-now]').first()).toBeAttached();
  await expect(other.locator('[data-line^="1:"][data-follow-now]').first()).toBeAttached();
});

test('three sets: named in the list, and the last song of the first one says so', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  await app.button('Open Live', { exact: true }).first().click();
  await app.settle();
  const name = app.t('Last of set {n}', { n: 1 });
  await expect(strip(app)).not.toHaveAttribute('aria-label', new RegExp(name));
  // The demo's set 1 is four songs.
  for (let i = 0; i < 3; i++) await next(app);
  await expect(strip(app)).toHaveAttribute('aria-label', new RegExp(name));
  await app.check('the last song of set 1');
  await openSetlistView(app);
  const list = app.page.getByRole('list', { name: app.t('Setlist') }).filter({ visible: true }).first();
  await expect(list.locator('[data-set-head]')).toHaveText([app.t('Set {n}', { n: 1 }), app.t('Set {n}', { n: 2 }), app.t('Set {n}', { n: 3 })], { ignoreCase: true });
  await app.check('the sets in the setlist');
});

test('setlist changes not saved: Live asks, and opens without them if that is the answer', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  const songs = await showGigSetlist(app);
  await savedSetlistButton(app, songs).click();
  await app.page.getByRole('button', { name: /Wedding — dinner \+ party/i }).last().click();
  await app.settle();
  const close = app.page.getByRole('button', { name: app.t('Close sheet'), exact: true }).filter({ visible: true });
  if (await close.count()) await close.last().click();
  await app.settle();
  await app.button('Open Live', { exact: true }).first().click();
  const ask = app.page.getByRole('dialog', { name: app.t('Save the setlist changes?') });
  await expect(ask).toBeVisible();
  await expect(liveDialog(app, SEED.gigToday)).toHaveCount(0);
  await app.check('Live asks about the setlist changes');
  await ask.getByRole('button', { name: app.t('Open without them') }).click();
  await expect(liveDialog(app, SEED.gigToday)).toBeAttached();
  await expectSong(app.page, 'Superstition');
});

test('no signal: the line over Live stops promising that the band follows', async ({ app, context }) => {
  await openEvent(app, SEED.gigToday);
  const bar = eventDetail(app).getByTestId('ed-primary-bar');
  await expect(bar).toContainText(app.t('The band follows your screen'));
  await context.setOffline(true);
  await expect(bar).toContainText(app.t("Offline · the band can't follow you"));
  await app.check('the way into Live with no signal');
  await context.setOffline(false);
  await expect(bar).toContainText(app.t('The band follows your screen'));
});

test('a member with no signal: one truth on the screen, and it follows again by itself', async ({ app, context }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  await state(other, 'following');
  await context.setOffline(true);
  await state(other, 'cut');
  await expect(transport(other)).toContainText(app.t('No signal'));
  await expect(other.getByText(app.t('Offline · not following')).filter({ visible: true }).first()).toBeVisible();
  await context.setOffline(false);
  await state(other, 'following');
});

test('Play setlist on the gig: only for you, and nothing starts before Play', async ({ app }) => {
  await openEvent(app, SEED.gigToday);
  if (await isWide(app)) await eventDetail(app).getByRole('tab', { name: app.t('Setlist') }).click();
  else await eventDetail(app).getByTestId('tile-setlist').click();
  await app.button('Play setlist', { exact: true }).first().click();
  const card = app.page.locator('[data-song-soon="tap"]').filter({ visible: true }).first();
  await expect(card).toContainText(app.t('Only for you'));
  await app.page.waitForTimeout(4_000);
  await expect(card).toBeVisible();
  await app.check('Play setlist waits');
  await card.getByRole('button').click();
  await expect(card).toHaveCount(0);
});

test('the leader’s phone is gone: the other admin takes the lead from the song', async ({ app }) => {
  test.slow();
  await openLiveOn(app, SEED.gigToday);
  await big(app.page).click();
  const other = await member(app, SEED.gigToday, 'admin');
  const take = transport(other).getByRole('button', { name: app.t('Take the lead') });
  await expect(take).toHaveCount(0);
  await app.page.goto('about:blank');
  await expect(take).toBeVisible({ timeout: 30_000 });
  // A tap meant for what stood there a moment ago does nothing (the bar's own rule).
  await other.waitForTimeout(1_500);
  await take.click();
  // It leads now: the same bar as every leader's.
  await expect(take).toHaveCount(0);
  await expect(other.getByText(app.t('Leading'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(big(other)).toHaveAttribute('data-state', /^(play|going)$/);
});

// The third walk, R1: "In sync with the leader" over Live with nobody there. The page says how Live works; Live, who leads.
test.describe('a member before anybody leads', () => {
  test.use({ role: 'member' });

  test('the gig page never says in sync: Live says who it waits for', async ({ app }) => {
    // The page says how Live works over its Live button: the soundcheck is now.
    await app.editDb((db) => {
      Object.assign(db.events.find((e) => e.title === SEED.gigToday)!, { load_in_time: '08:30', soundcheck_time: '10:15', start_time: '13:00', end_time: '15:30' });
    });
    await openEvent(app, SEED.gigToday);
    await expect(eventDetail(app).getByTestId('ed-primary-bar')).toContainText(app.t('In Live you follow the leader'));
    await app.button('Open Live', { exact: true }).first().click();
    await state(app.page, 'alone');
    await expect(big(app.page)).toContainText(app.t('Waiting for the leader'), { ignoreCase: true });
  });
});

// The third walk, R6: "VORSCHAU · 02/…". Whatever else the line says, the song's number is whole.
test('a look at another song: its number is never cut', async ({ app }) => {
  await openLiveOn(app, SEED.gigToday);
  const other = await member(app, SEED.gigToday);
  if ((other.viewportSize()?.width ?? 0) < 600) await other.setViewportSize({ width: 360, height: 780 });
  await transport(other).getByRole('button', { name: app.t('Next song'), exact: true }).click();
  await state(other, 'back');
  const where = other.locator('[data-v2-where]').filter({ visible: true });
  if (!(await where.count())) return; // a rail or a page of its own beside the song: the number is in the list
  const cut = await where.evaluate((el) => {
    const room = el.closest('[data-v2-status]')!.getBoundingClientRect();
    return el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline' ? 'cut' : el.getBoundingClientRect().right > room.right + 0.5 ? 'out' : '';
  });
  expect(cut).toBe('');
  await expect(where).toHaveText(/^02\/\d\d$/);
  // At 200% too the words beside it are whole or not there at all, never the top half of them.
  await largeText({ ...app, page: other, settle: async () => {} } as App);
  const half = await where.evaluate((el) => {
    const box = el.nextElementSibling!.getBoundingClientRect();
    const words = el.nextElementSibling!.lastElementChild!.getBoundingClientRect();
    return words.top < box.bottom - 4 && words.bottom > box.bottom + 8;
  });
  expect(half).toBe(false);
});

// The fourth walk, X2: at 200% the head left the songs half a row, and "End 11:30 PM" was off the screen.
test('@smoke the setlist in large text: every time whole and the same size, three songs under the thumb', async ({ app }) => {
  if ((app.page.viewportSize()?.width ?? 0) < 420) await app.page.setViewportSize({ width: 360, height: 780 });
  await openLiveOn(app, SEED.gigToday);
  await openSetlistView(app);
  await largeText(app);
  const live = liveDialog(app, SEED.gigToday);
  const times = await live.getByRole('list', { name: app.t('Run of show') }).locator('li').evaluateAll((all) =>
    all.map((li) => {
      const words = Array.from(li.children) as HTMLElement[];
      return {
        size: getComputedStyle(words[words.length - 1]).fontSize,
        out: words.some((w) => { const at = document.createRange(); at.selectNodeContents(w); const r = at.getBoundingClientRect(); return r.right > innerWidth || r.left < 0; }),
      };
    }),
  );
  expect(times.length).toBe(4);
  expect(times.filter((x) => x.out)).toEqual([]);
  expect(new Set(times.map((x) => x.size)).size).toBe(1);
  if (await isWide(app)) return;
  // The head goes up with the list: from the second song on, the one that is on and the ones after it have the whole height.
  // (On its side the head is beside them: it is enough that Next is on the screen.)
  await next(app);
  if ((app.page.viewportSize()?.height ?? 0) <= 520) return;
  const rows = live.locator('[data-setlist-songs] li').filter({ visible: true });
  const seen = () => rows.evaluateAll((all) => {
    const foot = Array.from(document.querySelectorAll('[data-v2-transport]')).filter((e) => e.getClientRects().length).pop()!.getBoundingClientRect().top;
    return all.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= -1 && b.bottom <= foot + 1; }).length;
  });
  await expect.poll(seen).toBeGreaterThanOrEqual(3);
});

// The fifth walk: on the closed Duo on its side Exit was under the fold of its own column.
test('@smoke Exit is always under the thumb in large text: the song, the setlist, moved up too', async ({ app }) => {
  if ((app.page.viewportSize()?.width ?? 0) < 420) await app.page.setViewportSize({ width: 360, height: 780 });
  await openLiveOn(app, SEED.gigToday);
  await largeText(app);
  const reach = async (what: string) => {
    // On the Duo as a book a song has Exit in its Options, which are in the bar.
    const exit = app.page.getByRole('button', { name: app.t('Exit Live'), exact: true }).filter({ visible: true });
    const way = (await exit.count()) ? exit : app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true });
    const wrong = await way.evaluateAll((all) =>
      all.some((el) => { const r = el.getBoundingClientRect(); const at = (y: number) => el.contains(document.elementFromPoint((r.left + r.right) / 2, y)); return at(r.top + 4) && at(r.bottom - 4); }) ? '' : `${all.length} there, none to tap`);
    expect(wrong, what).toBe('');
  };
  await reach('the song');
  await openSetlistView(app);
  await reach('the setlist');
  await next(app);
  await app.page.waitForTimeout(800);
  await reach('the setlist, second song');
});

// The fifth walk: "WAITING FOR THE LEADER" touched Next on the closed Duo on its side.
for (const lang of ['en', 'pt'] as const) {
  test.describe(`waiting for the leader in ${lang}`, () => {
    test.use({ role: 'member', lang });
    test('@smoke at 200% the words stay in their place', async ({ app }) => {
      await openEvent(app, SEED.gigToday);
      await app.button('Open Live', { exact: true }).first().click();
      await state(app.page, 'alone');
      await largeText(app);
      const lack = () => big(app.page).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const at = el.getBoundingClientRect();
        return Math.max(0, ...Array.from(r.getClientRects()).map((b) => Math.round(Math.max(at.left - b.left, b.right - at.right))));
      });
      expect(await lack()).toBe(0);
    });
  });
}

// The fourth walk: the top of the big "3" was cut away at 200%.
test('@smoke the count-in in large text: the number is whole', async ({ app }) => {
  if ((app.page.viewportSize()?.width ?? 0) < 420) await app.page.setViewportSize({ width: 360, height: 780 });
  await openLiveOn(app, SEED.gigToday);
  await largeText(app);
  // Read in one go while it is up: on a slow machine the count was over between finding it and measuring it.
  // The number is in the bar (or in the strip on top where the bar isn't). A digit is as tall as 0.73 of its size, in the
  // middle of its box: all of it is on the screen and inside everything around it that cuts.
  const seen = app.page.waitForFunction(() => {
    const el = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="countin-number"]'))
      .find((x) => /\d/.test(x.textContent ?? '') && x.getBoundingClientRect().height > 0 && x.checkVisibility({ visibilityProperty: true }));
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const tall = parseFloat(getComputedStyle(el).fontSize) * 0.73;
    const glyph = { top: (r.top + r.bottom - tall) / 2, bottom: (r.top + r.bottom + tall) / 2, left: r.left, right: r.right };
    let box = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
    for (let up = el.parentElement; up; up = up.parentElement) {
      if (getComputedStyle(up).overflow === 'visible') continue;
      const b = up.getBoundingClientRect();
      box = { top: Math.max(box.top, b.top), left: Math.max(box.left, b.left), bottom: Math.min(box.bottom, b.bottom), right: Math.min(box.right, b.right) };
    }
    return { over: Math.round(tall - r.height), cut: Math.round(Math.max(0, box.top - glyph.top, glyph.bottom - box.bottom, box.left - glyph.left, glyph.right - box.right)) };
  }, undefined, { timeout: 30_000 });
  await big(app.page).click();
  const { over, cut } = (await (await seen).jsonValue())!;
  expect(cut, 'nothing of the number is cut').toBeLessThanOrEqual(1);
  expect(over).toBeLessThanOrEqual(1);
});

// The fourth walk: with Stop beside it, the round Options was past the edge (the longest name for Play).
for (const lang of ['fr', 'es'] as const) {
  test.describe(`the stage manager's bar in ${lang}`, () => {
    test.use({ lang });
    test('@smoke ends where the page does', async ({ app }) => {
      await openLiveOn(app, SEED.gigToday);
      await (await liveControl(app, liveDialog(app, SEED.gigToday), 'Playback: run the tracks from here')).click();
      await app.settle();
      // Nothing past the edge, and no button over the one beside it.
      const wrong = () => transport(app.page).evaluate((bar) => {
        const all = Array.from(bar.querySelectorAll('button')).map((b) => b.getBoundingClientRect()).filter((b) => b.width);
        const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
        return { past: all.filter((b) => b.right > bar.getBoundingClientRect().right + 0.5).length, over: all.filter((a, i) => all.some((b, j) => j > i && over(a, b))).length };
      });
      expect(await wrong()).toEqual({ past: 0, over: 0 });
      await largeText(app);
      expect(await wrong()).toEqual({ past: 0, over: 0 });
    });

    // One pixel, on GitHub (Dec 28): the place in the song under Pause was wider than Play's words, and pushed Stop.
    test('@smoke nothing in it moves: stopped, count-in, playing and "Hold to stop"', async ({ app }) => {
      test.slow();
      await openLiveOn(app, 'Weekly rehearsal');
      await (await liveControl(app, liveDialog(app, 'Weekly rehearsal'), 'Playback: run the tracks from here')).click();
      await app.settle();
      const { page } = app;
      // On GitHub the words were wider than here: whatever they are as wide as, the buttons stay.
      await widerFont(page);
      /** Where each button starts and ends, to the tenth of a pixel. */
      const places = () => transport(page).evaluate((bar) => Array.from(bar.querySelectorAll('button:not([data-from-top])')).map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.bottom].map((n) => Math.round(n * 10) / 10); }));
      const stopped = await places();
      await big(page).click();
      await state(page, 'going');
      // What only says "Count-in" is no button: the others.
      expect(await places(), 'count-in').toEqual(stopped.filter((_, i) => i !== 1));
      await state(page, 'pause');
      await page.waitForTimeout(2_500);
      expect(await places(), 'playing').toEqual(stopped);
      await transport(page).locator('[data-main-room] + button').click();
      await expect(transport(page).locator('[data-told]')).toBeVisible();
      expect(await places(), 'Hold to stop').toEqual(stopped);
    });
  });
}
