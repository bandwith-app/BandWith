import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * 1.0.37: a notification about a song or a setlist opens that one, with what
 * changed in view, lit and not covered; a suggestion opens with its answer in
 * view. (Every notification over every screen, and Back: notification-front.)
 */

const SETLIST = 'Rooftop set';
const SONG = 'Paper Boats';
const FAR = 'Bay Ridge Rain';

const push = (app: App, detail: Record<string, unknown>) =>
  app.page.evaluate((d) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: d })), detail);

type Db = Record<string, Array<Record<string, string>>>;
const idOf = async (app: App, table: string, name: string) => {
  const db = (await app.readDb()) as Db;
  const row = db[table].find((r) => (r.title ?? r.name) === name);
  if (!row) throw new Error(`no ${name} in ${table}`);
  return row.id;
};

const shot = async (app: App, name: string) => {
  const dir = process.env.LIVE_SHOTS;
  if (dir) await app.page.screenshot({ path: `${dir}/${name}-${test.info().project.name}.png` });
};

/** What the eye finds there is the element itself: its first line inside the screen, nothing over it. */
const seen = (el: Locator) =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const y = r.top + Math.min(r.height, 48) / 2;
    const x = r.left + Math.min(r.width / 2, 60);
    if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return `off screen: ${Math.round(x)},${Math.round(y)} of ${innerWidth}x${innerHeight}`;
    const hit = document.elementFromPoint(x, y);
    return hit && (node.contains(hit) || hit.contains(node)) ? 'seen' : `covered by ${hit?.outerHTML.slice(0, 120)}`;
  });
const inView = async (el: Locator, what: string) => {
  await expect(el, what).toBeVisible();
  await expect.poll(() => seen(el), { message: what, timeout: 8000 }).toBe('seen');
};
const lit = async (el: Locator, what: string, offset = '3px') => {
  await expect(el, `${what} is lit`).toHaveAttribute('data-spotlight', /.*/);
  // Around it: inside, the line would run over its own words.
  await expect(el, `${what}: the outline is around it`).toHaveCSS('outline-style', 'solid');
  await expect(el, `${what}: the outline is around it`).toHaveCSS('outline-offset', offset);
};
/** Bringing it into view while its page slides in never pushes a page sideways. */
const straight = (app: App) =>
  expect
    .poll(() => app.page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => el.scrollLeft > 0 && getComputedStyle(el).overflowX === 'hidden').map((el) => el.className.toString().slice(0, 60))))
    .toEqual([]);

const setlistPage = (app: App) => app.page.locator('.bw-pane-detail').filter({ has: app.page.getByRole('heading', { name: SETLIST, level: 1 }), visible: true }).last();

test('@smoke a song changed: its page, with the key and tempo lit', async ({ app }) => {
  await push(app, { screen: 'repertoire', focus: { kind: 'song', id: await idOf(app, 'songs', SONG), parts: ['key', 'tempo'] } });
  await expect(songPage(app)).toBeVisible();
  await expect(songPage(app).getByRole('heading', { name: SONG, level: 1 })).toBeVisible();
  // The line under the title: "C · 96 BPM · 3:34".
  const details = songPage(app).locator('[data-spot-around]');
  await expect(details).toHaveCount(1);
  await expect(details).toContainText(/C · 96 BPM/);
  await lit(details, 'the key');
  await inView(details, 'the key and tempo');
  await straight(app);
  await shot(app, 'notify-song-key');
});

test('@smoke a song’s files changed, under long lyrics: brought into view', async ({ app }) => {
  await app.editDb((db) => {
    const s = db.songs.find((x) => x.title === 'Paper Boats')!;
    // Long, so what is under them starts off screen.
    s.lyrics = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} along the East River`).join('\n');
    s.youtube_url = 'https://www.youtube.com/watch?v=abcdefghijk';
  });
  await push(app, { screen: 'repertoire', focus: { kind: 'song', id: await idOf(app, 'songs', SONG), parts: ['media'] } });
  // They have their own sheet, open on them.
  const files = app.page.getByRole('dialog', { name: app.t('Files') }).getByRole('list', { name: app.t('Files') });
  await lit(files, 'the files');
  await inView(files, 'the files');
  await straight(app);
  await shot(app, 'notify-song-files');
});

test('@smoke over another song open there: the one it is about', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await push(app, { screen: 'repertoire', focus: { kind: 'song', id: await idOf(app, 'songs', SONG), parts: ['lyrics'] } });
  await expect(songPage(app).getByRole('heading', { name: SONG, level: 1 })).toBeVisible();
  await expect(songPage(app), 'the other song left').toHaveCount(1);
  await inView(songPage(app).getByRole('tabpanel'), 'the lyrics');
});

test('@smoke a song added at the end of a setlist: its row in view, lit', async ({ app }) => {
  await app.editDb((db) => {
    const set = db.setlists.find((x) => x.name === 'Rooftop set')!;
    const rows = db.setlist_songs.filter((r) => r.setlist_id === set.id);
    const song = db.songs.find((x) => !rows.some((r) => r.song_id === x.id))!;
    song.title = 'Bay Ridge Rain';
    // A long set: the new row starts far below.
    for (let i = 0; i < 14; i++) db.setlist_songs.push({ ...rows[i % rows.length], id: `20000000-0000-4000-8000-0000000005${String(i).padStart(2, '0')}`, position: 100 + i, set_number: 2 });
    db.setlist_songs.push({ ...rows[0], id: '20000000-0000-4000-8000-000000000599', song_id: song.id, position: 200, set_number: 2, created_at: new Date().toISOString() });
  });
  await push(app, { screen: 'repertoire', focus: { kind: 'setlist', id: await idOf(app, 'setlists', SETLIST), added: 1 } });
  await expect(setlistPage(app)).toBeVisible();
  const row = setlistPage(app).getByRole('listitem').filter({ hasText: FAR });
  await lit(row, 'the song added');
  await inView(row, 'the song added');
  await straight(app);
  await shot(app, 'notify-setlist-row');
});

test('@smoke songs moved in a setlist: that setlist, its name lit', async ({ app }) => {
  await push(app, { screen: 'repertoire', focus: { kind: 'setlist', id: await idOf(app, 'setlists', SETLIST) } });
  const title = setlistPage(app).getByRole('heading', { name: SETLIST, level: 1 });
  // A page's name: the frame tight around it, clear of the small line 4 px above (spotlight.css).
  await lit(title, 'the setlist’s name', '0px');
  await inView(title, 'the setlist’s name');
});

for (const [kind, line, tab] of [
  ['song', 'This song is no longer in the repertoire.', 'Ferry Lights'],
  ['setlist', 'This setlist is no longer there.', SETLIST],
] as const)
  test(`@smoke a ${kind} deleted since: its list, and one line says so`, async ({ app }) => {
    // The songs open and scrolled down: the line is above what is on screen.
    await openRepertoire(app);
    await app.page.getByTestId('rep-song-row').filter({ visible: true }).last().scrollIntoViewIfNeeded();
    await push(app, { screen: 'repertoire', focus: { kind, id: '30000000-0000-4000-8000-000000000001' } });
    await inView(app.page.getByText(app.t(line), { exact: true }).filter({ visible: true }).first(), 'the line');
    await expect(app.page.getByRole('button', { name: new RegExp(tab) }).filter({ visible: true }).first()).toBeVisible();
    // On two columns the first song of the list is beside it, as always.
    if (!(await app.page.locator('[data-bw-hub-shell="rail"], [data-bw-hub-shell="book"]').count())) await expect(songPage(app)).toHaveCount(0);
    await shot(app, `notify-${kind}-gone`);
  });

for (const lang of ['en', 'de'] as const)
  test.describe(`in ${lang}`, () => {
    test.use({ lang });
    test('@smoke a suggestion with long lyrics: Accept and Reject in view', async ({ app }) => {
      await app.editDb((db) => {
        const s = db.song_suggestions.find((x) => x.status === 'pending' && x.kind === 'lyrics')!;
        s.proposed = { ...(s.proposed as object), lyrics: Array.from({ length: 60 }, (_, i) => `Line ${i + 1} along the East River`).join('\n') };
      });
      const db = (await app.readDb()) as Db;
      const s = db.song_suggestions.find((x) => x.status === 'pending' && x.kind === 'lyrics')!;
      await push(app, { screen: 'songSuggestions', suggestionId: s.id });
      const page = app.page.getByRole('dialog', { name: app.t('Suggestions'), exact: true });
      for (const name of ['Accept', 'Reject', 'Accept with changes']) await inView(page.getByRole('button', { name: app.t(name), exact: true }), name);
      await shot(app, `notify-suggestion-${lang}`);
      // Its last field isn't left under the bar.
      await page.getByRole('textbox').scrollIntoViewIfNeeded();
      await inView(page.getByRole('textbox'), 'the reason');
    });
  });
