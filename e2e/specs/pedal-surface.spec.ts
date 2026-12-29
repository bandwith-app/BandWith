import { test, expect, type App } from '../fixtures';
import { liveControl, openEvent, SEED, systemBack, intoLive } from '../support/flows';
import { openWith } from '../support/rehearsal';
import { openRepertoire, openSongEditor, saveSongSection } from '../support/songs';
import { liveTransport, PLAY, songOnScreen } from '../support/live';

/**
 * A page-turner pedal turns the pages that are read, and only them. In Laptop pose the song is drawn over Live, which
 * stays mounted under it with the same pages: until Dec 26 the pedal turned those, out of sight, and then changed song.
 * So every check here says WHICH pages moved, not only that the song stayed.
 */
const FIRST = 'Paper Boats';
const SECOND = 'Superstition';

/** Every score that is mounted: where it is drawn, how far down it is, and how far it goes. */
const pages = (app: App) =>
  app.page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="score-pages"]')]
      .filter((el) => el.getClientRects().length)
      .map((el) => {
        let s: Element | null = el.parentElement;
        while (s && !(/auto|scroll/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight + 1)) s = s.parentElement;
        const over = !!el.closest('.bw-fold-split, [data-regia-full], .bw-song-only');
        return { on: over ? 'over' : 'under', at: Math.round(s?.scrollTop ?? 0), end: s ? Math.round(s.scrollHeight - s.clientHeight) : 0 };
      }),
  );
const read = async (app: App) => {
  const all = await pages(app);
  // What is under is the only thing there is where nothing is drawn over Live (a phone, a tablet).
  return all.find((p) => p.on === 'over') ?? all[0];
};
const hidden = async (app: App) => ((await pages(app)).some((p) => p.on === 'over') ? (await pages(app)).filter((p) => p.on === 'under').map((p) => p.at) : []);
const press = async (app: App, key: string) => {
  await app.page.keyboard.press(key);
  await app.settle();
};

/** Tonight's gig starts with a song that has three pages and words; the second one has words only. */
async function openLiveOnPages(app: App, { v2, view = 'score' }: { v2: boolean; view?: 'score' | 'lyrics' }) {
  await openWith(app, (db, ids) => {
    const gig = db.events.find((e) => e.title === 'Rooftop Session')!;
    const song = (title: string) => db.songs.find((s) => s.title === title)!;
    const rows = db.setlist_songs.filter((r) => r.setlist_id === gig.setlist_id).sort((a, b) => Number(a.position) - Number(b.position));
    for (const [i, title] of ['Paper Boats', 'Superstition'].entries()) {
      const was = rows.find((r) => r.song_id === song(title).id);
      if (was) was.song_id = rows[i].song_id;
      rows[i].song_id = song(title).id;
      Object.assign(song(title), { bpm: 60, time_signature: '4/4', count_in_bars: 2, lyrics: `# Verse\n${Array.from({ length: 50 }, (_, n) => `Line ${n + 1} of the song`).join('\n')}` });
    }
    gig.stage_manager_user_id = ids.me;
  });
  await app.page.evaluate((v) => localStorage.setItem('bw-song-opens', v), view);
  if (!v2) await app.editDb((db) => void (db.platform_switches = [...(db.platform_switches ?? []).filter((r) => r.key !== 'live_v2'), { key: 'live_v2', enabled: false }]));
  await openRepertoire(app);
  const editor = await openSongEditor(app, FIRST);
  await editor.locator('[data-pages-input]').setInputFiles(['e2e/assets/pages/ferry-lights.pdf', 'e2e/assets/pages/outro.jpg']);
  await expect(editor.getByTestId('slot-score').locator('[data-page]')).toHaveCount(3);
  await saveSongSection(app);
  // The demo keeps the files for this page only: from here on no reload.
  const calendar = app.page.getByRole('button', { name: new RegExp(`^${app.t('Calendar')}(,.*)?$`) }).first();
  await expect(async () => {
    if (!(await calendar.click({ trial: true, timeout: 1500 }).then(() => true, () => false))) {
      await systemBack(app);
      await app.settle();
      throw new Error('still behind a page');
    }
  }).toPass({ timeout: 25_000 });
  await openEvent(app, SEED.gigToday);
  await intoLive(app);
  await app.settle();
}

/** To the end of the pages with the pedal, one press at a time: each one moves what is read, and nothing else. */
async function throughThePages(app: App, song: () => Promise<string>, where: string) {
  await expect.poll(async () => (await read(app))?.end ?? 0, { message: `${where}: the pages are there` }).toBeGreaterThan(100);
  const first = await song();
  let at = (await read(app)).at;
  expect(at, `${where}: from the first page`).toBe(0);
  for (let i = 0; i < 20 && at < (await read(app)).end - 2; i++) {
    await press(app, i % 2 ? 'ArrowRight' : 'PageDown');
    const now = await read(app);
    expect(now.at, `${where}: press ${i + 1} turns the pages that are read`).toBeGreaterThan(at);
    expect((await hidden(app)).every((y) => y === 0), `${where}: the ones under them stay`).toBe(true);
    expect(await song(), `${where}: press ${i + 1} is still the same song`).toBe(first);
    at = now.at;
  }
  await press(app, 'PageUp');
  expect((await read(app)).at, `${where}: and back`).toBeLessThan(at);
  // Down to the end again (the pages may lie a little differently by now), and past it: the next song, as it always did.
  for (let i = 0; i < 20 && (await read(app)).at < (await read(app)).end - 2; i++) await press(app, 'PageDown');
  expect(await song(), `${where}: at the end, still the same song`).toBe(first);
  await press(app, 'PageDown');
  await expect.poll(song, { message: `${where}: after the last page, the next song` }).not.toBe(first);
}

/** The song's own name on what is read (a line under it may name the one the band sees). */
const shownSong = (app: App) => async () => {
  for (const name of ['.bw-fold-display :is(h1, h2)', '[data-regia-full] :is([data-v2-strip-title], [data-v2-title] h2)']) {
    const it = app.page.locator(name).filter({ visible: true }).first();
    if (await it.count()) return same(await it.innerText());
  }
  return same(await songOnScreen(app.page).innerText());
};
const same = (name: string) => [FIRST, SECOND].find((x) => name.toLowerCase().includes(x.toLowerCase())) ?? name;

/** The wedge may open on the song's name and the next one: here it shows the song. */
async function wedgeOnTheSong(app: App) {
  const words = app.page.locator('.bw-fold-deck').getByRole('button', { name: app.t('Lyrics'), exact: true }).first();
  if ((await words.getAttribute('aria-pressed')) === 'false') await words.click();
  await app.settle();
}

test.describe('a pedal turns the pages that are read', () => {
  test.use({ autoOpen: false });
  test.beforeEach(() => test.slow());

  test('@smoke Live', async ({ app }) => {
    await openLiveOnPages(app, { v2: true });
    await throughThePages(app, shownSong(app), 'Live');
  });

  test('@smoke the stage manager’s full screen', async ({ app }) => {
    await openLiveOnPages(app, { v2: true });
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Playback: run the tracks from here')).click();
    await app.settle();
    await throughThePages(app, shownSong(app), 'the stage manager');
  });

  test('@laptop the floor wedge (live_v2 off)', async ({ app }) => {
    await openLiveOnPages(app, { v2: false });
    await wedgeOnTheSong(app);
    await throughThePages(app, shownSong(app), 'the floor wedge');
  });

  /** `start` counts the band in. No settle in here: the count is what moves. */
  const heldInTheCount = async (app: App, start: () => Promise<void>) => {
    await expect.poll(async () => (await read(app))?.end ?? 0).toBeGreaterThan(100);
    // Its pages say which song it is (the second one has none): a phone on its side has no room for the name meanwhile.
    const withPages = async () => (await pages(app)).length > 0;
    await start();
    const count = app.page.getByTestId('countin-number').filter({ visible: true }).first();
    await expect(count).toBeVisible();
    for (const key of ['PageDown', 'ArrowRight', 'PageUp']) {
      await app.page.keyboard.press(key);
      await app.page.waitForTimeout(150);
      expect((await pages(app)).map((p) => p.at).filter(Boolean), `${key} in the count: no page moves`).toEqual([]);
      expect(await withPages(), `${key} in the count: the same song`).toBe(true);
      await expect(count, `${key}: the count goes on`).toBeVisible();
    }
    // The band is in: the pedal does what it does while a song plays.
    await expect(count).toHaveCount(0, { timeout: 20_000 });
    // Pressed again if need be: the number goes on the one, the pedal wakes a few hundredths of a second after.
    const turned = async () => ((await read(app))?.at ?? 0) > 0 || !(await withPages());
    await expect(async () => {
      if (!(await turned())) await app.page.keyboard.press('PageDown');
      await expect.poll(turned, { timeout: 2000 }).toBe(true);
    }).toPass({ timeout: 10_000 });
  };

  test('@smoke from Get ready to the first bar nothing moves, and the count goes on', async ({ app }) => {
    await openLiveOnPages(app, { v2: true });
    await heldInTheCount(app, () => liveTransport(app.page).getByRole('button', { name: app.t(PLAY), exact: true }).click());
  });

  test('@laptop the same in the floor wedge (live_v2 off)', async ({ app }) => {
    await openLiveOnPages(app, { v2: false });
    await wedgeOnTheSong(app);
    await heldInTheCount(app, () => app.page.locator('.bw-fold-deck').getByRole('button', { name: app.t('Count in the band'), exact: true }).click());
  });

  test('@smoke while a line is picked for a note the pedal does nothing', async ({ app }) => {
    await openLiveOnPages(app, { v2: true, view: 'lyrics' });
    const song = shownSong(app);
    await (await liveControl(app, app.page.locator('[data-bw-stage]').filter({ visible: true }).last(), 'Add note')).click();
    await app.settle();
    const goOn = app.button('Continue', { exact: true });
    if (await goOn.count()) await goOn.first().click();
    const bar = app.page.getByText(app.t('Tap the line for your note')).filter({ visible: true }).first();
    await expect(bar).toBeVisible();
    for (const key of ['PageDown', 'ArrowRight']) await press(app, key);
    expect(await song()).toBe(FIRST);
    await expect(bar).toBeVisible();
    // Put down: the pedal is back.
    await app.button('Cancel', { exact: true }).last().click();
    await app.settle();
    await press(app, 'ArrowRight');
    await expect.poll(song).toBe(SECOND);
  });
});
