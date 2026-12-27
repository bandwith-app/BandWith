import { expect, type Locator } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { App } from '../fixtures';
import { isLaptop } from './live';
import { backToList, openRepertoire, openSong, openSongMenus, pagePlay, songPage } from './songs';

/** Practice helpers: the demo's recording served as a hum, its clock run by the test, the song page playing. */

/** 40 s of a quiet hum as WAV: the browsers under test can't all play the demo's AAC track; only its clock matters. */
export function hum(seconds: number, rate = 8000): Buffer {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(600 * Math.sin((2 * Math.PI * 220 * i) / rate)), 44 + i * 2);
  return b;
}

/**
 * The demo's track (or the file at `url`), replaced by the hum, served with byte ranges as
 * Storage serves it (a browser only seeks in a file it can fetch by range).
 */
export async function serveTrack(app: App, url: string | RegExp = '**/hudson-line-track.m4a') {
  const body = hum(40);
  await app.page.route(url, (route) => {
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers()['range'] ?? '');
    if (!range) return route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'accept-ranges': 'bytes' }, body });
    const from = Number(range[1]);
    const to = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    return route.fulfill({
      status: 206,
      contentType: 'audio/wav',
      headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${body.length}` },
      body: body.subarray(from, to + 1),
    });
  });
}

/**
 * The recording's clock, run by the test: the page's audio never really plays (headless Linux
 * buffers and stalls at random, CI #708), it moves on a steady clock from where it is put.
 * Play, pause, a seek, the end and timeupdate reach the player as the browser sends them; the
 * file itself (the hum) is still loaded, for its length. A real stall is covered by
 * src/lib/__tests__/audioPlayer.clock.test.ts.
 */
export async function steadyClock(app: App) {
  await app.page.evaluate(() => {
    type Clock = { base: number; since: number | null; tick: number | null };
    const clocks = new WeakMap<HTMLMediaElement, Clock>();
    const proto = HTMLAudioElement.prototype;
    const of = (a: HTMLMediaElement): Clock => {
      let c = clocks.get(a);
      if (!c) clocks.set(a, (c = { base: 0, since: null, tick: null }));
      return c;
    };
    const end = (a: HTMLMediaElement) => (Number.isFinite(a.duration) && a.duration > 0 ? a.duration : Infinity);
    const now = (a: HTMLMediaElement) => {
      const c = of(a);
      return Math.min(end(a), c.since === null ? c.base : c.base + (performance.now() - c.since) / 1000);
    };
    const stop = (a: HTMLMediaElement) => {
      const c = of(a);
      c.base = now(a);
      c.since = null;
      if (c.tick !== null) window.clearInterval(c.tick);
      c.tick = null;
    };
    Object.defineProperty(proto, 'currentTime', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return now(this);
      },
      set(this: HTMLMediaElement, v: number) {
        const c = of(this);
        c.base = Math.max(0, Math.min(end(this), v));
        if (c.since !== null) c.since = performance.now();
        this.dispatchEvent(new Event('seeking'));
        this.dispatchEvent(new Event('seeked'));
        this.dispatchEvent(new Event('timeupdate'));
      },
    });
    Object.defineProperty(proto, 'paused', {
      configurable: true,
      get(this: HTMLMediaElement) {
        return of(this).since === null;
      },
    });
    Object.defineProperty(proto, 'seeking', { configurable: true, get: () => false });
    Object.defineProperty(proto, 'readyState', { configurable: true, get: () => 4 });
    proto.play = function (this: HTMLMediaElement) {
      const c = of(this);
      if (c.since === null) {
        if (now(this) >= end(this)) c.base = 0;
        c.since = performance.now();
        this.dispatchEvent(new Event('play'));
        this.dispatchEvent(new Event('playing'));
        c.tick = window.setInterval(() => {
          this.dispatchEvent(new Event('timeupdate'));
          if (now(this) >= end(this)) {
            stop(this);
            this.dispatchEvent(new Event('pause'));
            this.dispatchEvent(new Event('ended'));
          }
        }, 250);
      }
      return Promise.resolve();
    };
    // Another file (or none): back to its start, as a browser does.
    const load = proto.load;
    proto.load = function (this: HTMLMediaElement) {
      stop(this);
      of(this).base = 0;
      load.call(this);
    };
    proto.pause = function (this: HTMLMediaElement) {
      if (of(this).since === null) return;
      stop(this);
      this.dispatchEvent(new Event('pause'));
    };
  });
}

/** The song page's one button, by the name these walks use. */
export { pagePlay as playButton };

/** Play, on the song page that is open: from here on Practice is the page itself. */
export const playing = (app: App) => expect(pagePlay(app)).toHaveAttribute('data-play', 'playing', { timeout: 30_000 });

/** Something in the song page's menus. While the song plays they go by themselves after a moment: they are brought back and it is tried again. */
export async function inMenus(app: App, act: (page: Locator) => Promise<unknown>) {
  await expect(async () => {
    await openSongMenus(app);
    await act(songPage(app));
  }).toPass({ timeout: 30_000 });
}

/** The one button, pressed: Play, Pause, or Stop during the count. */
export const pressPlay = (app: App) => inMenus(app, () => pagePlay(app).click({ timeout: 3_000 }));

/** Repertoire → the song's page → Play, counted in and playing. The page itself: nothing opens over it. */
export async function practise(app: App, title: string) {
  await openRepertoire(app);
  await openSong(app, title);
  await pressPlay(app);
  await playing(app);
  return songPage(app);
}

/** The bar the song goes to, with the page's own cursor (0: the first; seconds for a song with no BPM). */
export const seekTo = (app: App, bar: number) =>
  inMenus(app, (page) => page.locator('[data-song-transport]').getByRole('slider', { name: app.t('Position') }).fill(String(bar), { timeout: 3_000 }));

/** A song to its end, in the page: the file is put on its last second. */
export const nearTheEnd = (app: App) =>
  inMenus(app, async (page) => {
    const bar = page.locator('[data-song-transport]').getByRole('slider', { name: app.t('Position') });
    await bar.fill((await bar.getAttribute('max', { timeout: 3_000 }))!, { timeout: 3_000 });
  });

/** My setup, open: the sheet. */
export async function openMySetup(app: App) {
  await inMenus(app, (page) => page.getByRole('button', { name: app.t('My setup'), exact: true }).click({ timeout: 3_000 }));
  const sheet = app.page.getByRole('dialog', { name: app.t('My setup') }).filter({ visible: true });
  await expect(sheet).toBeVisible();
  await app.settle();
  return sheet;
}
export async function closeSheet(app: App) {
  await app.page.keyboard.press('Escape');
  await expect(app.page.getByRole('dialog', { name: app.t('My setup') })).toHaveCount(0);
  await app.settle();
}

/** Out of the song page with its own Back, or on the Duo as a book the strip's. */
export async function leaveSong(app: App) {
  const back = app.page.getByRole('button', { name: new RegExp(`^(${app.t('Go back')}|${app.t('Back')})$`) }).filter({ visible: true });
  await backToList(app);
  await openSongMenus(app);
  const own = songPage(app).getByRole('button', { name: app.t('Back'), exact: true });
  // On a tablet on its side and on a computer it stays beside its list (two columns, 12-27): the page's Back is Repertoire's.
  if (!(await own.isVisible()) && (await app.page.locator('[data-bw-hub-shell="rail"]').filter({ visible: true }).count())) return;
  await ((await own.isVisible()) ? own : back.last()).click();
  await expect(songPage(app)).toHaveCount(0);
}

/** Out of a song opened from Home: Home again. On two columns the song is part of Repertoire, so its Back is the one. */
export async function leaveSongForHome(app: App) {
  await leaveSong(app);
  const hub = app.page.locator('[data-bw-hub-shell="rail"]').filter({ visible: true });
  if (!(await hub.count())) return;
  await hub.getByRole('button', { name: app.t('Back'), exact: true }).first().click();
  await expect(hub).toHaveCount(0);
}

/** Repertoire → Setlists → one of them: its page. */
export async function openSetlist(app: App, name: string) {
  await openRepertoire(app);
  await app.page
    .getByRole('tab', { name: new RegExp(`^${app.t('Setlists')}`) })
    .or(app.page.getByRole('button', { name: new RegExp(`^${app.t('Setlists')}`) }))
    .filter({ visible: true })
    .first()
    .click();
  await app.settle();
  await app.page.getByRole('button').filter({ hasText: name, visible: true }).first().click();
  await app.settle();
  const panel = app.page.locator('.bw-pane-detail').filter({ hasText: name, visible: true }).last();
  await expect(panel).toBeVisible();
  return panel;
}

/** A setlist's songs, in this order (the demo's sets are cut to what a test needs). */
export async function setlistOf(app: App, name: string, titles: string[], change?: (songOf: (title: string) => Record<string, unknown>) => void) {
  await app.editDb((db) => {
    const songs = db.songs as (Record<string, unknown> & { id: string; title: string })[];
    const setlist = (db.setlists as { id: string; name: string; song_count?: number; total_duration_seconds?: number }[]).find((x) => x.name === name)!;
    const of = (title: string) => songs.find((s) => s.title === title)!;
    change?.(of);
    db.setlist_songs = [
      ...(db.setlist_songs as { setlist_id: string }[]).filter((x) => x.setlist_id !== setlist.id),
      ...titles.map((title, i) => ({ id: `row-${i}`, setlist_id: setlist.id, song_id: of(title).id, position: i + 1, set_number: 1, notes: null, created_at: '2026-11-01T12:00:00.000Z' })),
    ];
    setlist.song_count = titles.length;
    setlist.total_duration_seconds = titles.reduce((n, title) => n + Number(of(title).duration_seconds ?? 0), 0);
  });
}

/**
 * The block 3 screenshot of a case on this device project:
 * `e2e/.results/shots/<case>[-<state>]-<project>.png` (CI uploads the folder).
 */
export async function caseShot(app: App, project: string, name: string) {
  const dir = fileURLToPath(new URL('../.results/shots/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  await app.page.screenshot({ path: `${dir}${name}-${project}.png` });
}

/** A page of music as a picture (a score to show): five staves under the title. */
export function scorePicture(title: string): string {
  const staff = (y: number) =>
    [0, 1, 2, 3, 4].map((l) => `<path d="M60 ${y + l * 12}H740"/>`).join('') +
    [60, 230, 400, 570, 740].map((x) => `<path d="M${x} ${y}v48"/>`).join('') +
    Array.from({ length: 16 }, (_, i) => `<ellipse cx="${90 + i * 41}" cy="${y + 42 - ((i * 5) % 7) * 6}" rx="8" ry="6" fill="#111"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000"><rect width="800" height="1000" fill="#fff"/><text x="400" y="80" text-anchor="middle" font-family="serif" font-size="36">${title}</text><g stroke="#111" stroke-width="1.5">${[150, 300, 450, 600, 750].map(staff).join('')}</g></svg>`;
}

/** A stand-in for an outside player (YouTube, Spotify): the suite never reaches the internet. */
export async function stubPlayer(app: App, url: string, label: string) {
  await app.page.route(url, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#111;color:#eee;font:14px sans-serif">${label}</body>`,
    }),
  );
}

/** Home's Your turn (Band desk in Laptop pose) → Open: the song to practice. */
export async function openToPractise(app: App, title: string) {
  const name = `${app.t('Open')}: ${title}, ${app.t('To practice')}`;
  const where = isLaptop() ? app.page.getByRole('region', { name: app.t('Band desk') }).getByTestId('your-turn') : app.page.getByTestId('your-turn');
  const more = where.getByRole('button', { name: /^\d+ / }).filter({ hasText: /\d/ }).last();
  if (!(await where.getByRole('button', { name }).isVisible()) && (await more.isVisible())) await more.click();
  await where.getByRole('button', { name }).click();
}
