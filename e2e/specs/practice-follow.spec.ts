import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Practice follows the song (owner 12-18, "ok"): in the reader Practice
 * opens, the line being sung and the chord being played light up and stay
 * in view while the song's recording plays in the mini player, as Stage
 * follows the band. With no recording, Play counts in and follows the song
 * at its BPM, with the beat light.
 *
 * The demo's "Ferry Lights" plays the tempo test's track (bar 1 at 0:01,
 * 120 BPM then 92 from 0:17) with its lines synced (Sync lines): the Chorus
 * starts at 0:17, its third sung line ("1:3") at about 0:28. At one tempo it
 * would be the fourth by 0:29 (Codex 12-18 #11: the map is what's checked).
 */

/** 40 s of a quiet hum as WAV: the browsers under test can't all play the demo's AAC track; only its clock matters. */
function hum(seconds: number, rate = 8000): Buffer {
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

/** The demo's track, replaced by the hum, served with byte ranges as Storage serves it (a browser only seeks in a file it can fetch by range). */
async function serveTrack(app: App) {
  const body = hum(40);
  await app.page.route('**/hudson-line-track.m4a', (route) => {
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

const reader = (app: App, title: string) => app.page.getByRole('dialog', { name: new RegExp(` · ${title}$`) }).filter({ visible: true });
const litLine = (r: Locator) => r.locator('[data-line][data-follow-now]');
/** The reader's Close ("Close lyrics" in the Lyrics view). */
const closeButton = (app: App, r: Locator) => r.getByRole('button', { name: new RegExp(`^(${app.t('Close')}|${app.t('Close lyrics')})$`) });

/** Repertoire → the song's page → Practice: the reader, full screen. */
async function practise(app: App, title: string) {
  await openRepertoire(app);
  await openSong(app, title);
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).click();
  await app.settle();
  const r = reader(app, title);
  await expect(r).toBeVisible();
  return r;
}

/** The reader's views and switches, opened again if following the song folded them away. */
async function controls(app: App, r: Locator) {
  const header = r.getByTestId('reader-header');
  if ((await header.getAttribute('data-collapsed')) !== null) {
    await header.getByRole('button', { name: app.t('Show controls'), exact: true }).click();
    await expect(header).not.toHaveAttribute('data-collapsed', '');
  }
  return r.getByTestId('reader-more');
}

/**
 * Moves the recording to `s` seconds with the mini player's bar, as a musician can: on a tablet
 * it sits over the reader; on a phone the reader covers it, so the reader is closed, the
 * recording moved, and Practice opened again (the recording plays on). Returns the reader.
 */
async function seek(app: App, r: Locator, title: string, s: number): Promise<Locator> {
  const player = app.page.locator('.bw-mini-player');
  const bar = player.getByRole('slider', { name: app.t('Position') });
  const pause = player.getByRole('button', { name: app.t('Pause'), exact: true });
  await expect.poll(async () => Number((await bar.getAttribute('max')) ?? 0), { timeout: 20_000 }).toBeGreaterThan(30);
  const reachable = await bar.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return !!document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.bw-mini-player');
  });
  if (reachable) {
    await bar.fill(String(s));
    // A slow runner may have let the recording reach its end meanwhile: it plays again from the bar.
    if (!(await pause.isVisible())) await player.getByRole('button', { name: app.t('Play'), exact: true }).click();
    return r;
  }
  // The follow may have folded the header (and Close with it) away.
  await controls(app, r);
  await closeButton(app, r).click();
  await expect(r).toHaveCount(0);
  // Paused while the reader opens again (unless it already reached its end): on a slow runner the
  // recording would play on past the song's end before the reader is back, and nothing would be lit.
  if (await pause.isVisible()) await pause.click({ timeout: 2_000 }).catch(() => undefined);
  await expect(pause).toHaveCount(0);
  await bar.fill(String(s));
  // Practice rests above the mini player (Duo Laptop pose: the player sat on it), so it takes the tap.
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).click();
  await app.settle();
  const again = reader(app, title);
  await expect(again).toBeVisible();
  // The reader's own Play resumes the recording where the bar was put.
  await again.getByRole('button', { name: app.t('Play'), exact: true }).click();
  return again;
}

/**
 * The recording's clock, run by the test: the page's audio never really plays (headless Linux
 * buffers and stalls at random, CI #708), it moves on a steady clock from where it is put.
 * Play, pause, a seek, the end and timeupdate reach the player as the browser sends them; the
 * file itself (the hum) is still loaded, for its length. A real stall is covered by
 * src/lib/__tests__/audioPlayer.clock.test.ts.
 */
async function steadyClock(app: App) {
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

/** Where the recording is, as the mini player shows it ("0:23 / 0:40"). */
async function playedSeconds(app: App): Promise<number> {
  const text = (await app.page.locator('.bw-mini-player').textContent()) ?? '';
  const m = /(\d+):(\d\d)\s*\/\s*\d+:\d\d/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity;
}

/** The lit line sits inside what the reader shows of the song (it scrolled there). */
async function inView(app: App, r: Locator, line: Locator) {
  const body = r.locator('.bw-reader-body');
  await expect
    .poll(async () => {
      const b = await body.boundingBox();
      const l = await line.boundingBox();
      return !!b && !!l && l.y >= b.y - 1 && l.y + l.height <= b.y + b.height + 1;
    }, { timeout: 10_000 })
    .toBe(true);
}

test('@smoke Practice: the lyrics follow the recording, lit and in view, in every view', async ({ app }) => {
  test.slow();
  await serveTrack(app);
  await steadyClock(app);
  let r = await practise(app, 'Ferry Lights');
  // The recording plays in the mini player: the reader's Pause is there.
  await expect(r.getByRole('button', { name: app.t('Pause'), exact: true })).toBeVisible({ timeout: 20_000 });
  const sw = (await controls(app, r)).getByRole('switch', { name: app.t('Moving highlight') });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(litLine(r)).toHaveCount(1, { timeout: 10_000 });

  // 0:30, past the tempo change (92 from 0:17): the Chorus's third sung line, lit and scrolled
  // into view. At one tempo (no tempo map) it would already be the fourth.
  r = await seek(app, r, 'Ferry Lights', 30);
  await expect(litLine(r)).toHaveAttribute('data-line', '1:3', { timeout: 10_000 });
  await inView(app, r, litLine(r));
  await app.check('practice, the recording followed');
  // Back to the Chorus's start: the 40 s file has room for the views below.
  r = await seek(app, r, 'Ferry Lights', 18);
  await expect(litLine(r)).toHaveAttribute('data-line', /^1:/, { timeout: 10_000 });

  // Each view: Lyrics & chords (the chord being played lights too, as in Stage), Lyrics, then the Chord chart.
  // The follow's scroll can fold the controls between the check and the tap: open them again and retry.
  const view = async (name: string) =>
    expect(async () => {
      const more = await controls(app, r);
      await more.getByRole('tablist', { name: app.t('Song view') }).getByRole('tab', { name: app.t(name), exact: true }).click({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
  await view('Lyrics & chords');
  await expect(litLine(r)).toHaveAttribute('data-line', /^1:/, { timeout: 5_000 });
  await expect(r.locator('[data-follow-chord="now"]')).toHaveCount(1, { timeout: 5_000 });
  await view('Lyrics');
  await expect(litLine(r)).toHaveAttribute('data-line', /^1:/, { timeout: 5_000 });
  await view('Chord chart');
  await expect(r.locator('[data-structure-section="1"][data-follow-now]')).toBeVisible({ timeout: 5_000 });
  await expect(r.locator('[data-structure-section][data-follow-now] [data-follow-chord="now"]')).toHaveCount(1, { timeout: 5_000 });
  await view('Lyrics & chords');

  // Pause: nothing lit. Play again: it picks up where the recording is.
  await r.getByRole('button', { name: app.t('Pause'), exact: true }).click();
  await expect(r.locator('[data-follow-now]')).toHaveCount(0);
  await r.getByRole('button', { name: app.t('Play'), exact: true }).click();
  await expect(litLine(r)).toHaveCount(1, { timeout: 10_000 });

  // The switch: off, nothing moves; on again, it follows.
  await (await controls(app, r)).getByRole('switch', { name: app.t('Moving highlight') }).click();
  await expect(r.locator('[data-follow-now]')).toHaveCount(0);
  await (await controls(app, r)).getByRole('switch', { name: app.t('Moving highlight') }).click();
  await expect(litLine(r)).toHaveCount(1, { timeout: 10_000 });

  // Closing the reader stops it.
  await closeButton(app, r).click();
  await expect(app.page.locator('[data-follow-now]')).toHaveCount(0);
});

test('Practice with no recording: Play counts in, then the song follows its BPM; Stop ends it', async ({ app }) => {
  // "Last Train to Bay Ridge": 108 BPM, no recording. With no length its lines take two bars each
  // (with its 3:42 they spread over the whole song, a line every ~20 s).
  await app.editDb((db) => {
    const song = (db.songs as { title: string; duration_seconds?: number | null }[]).find((s) => s.title === 'Last Train to Bay Ridge')!;
    song.duration_seconds = null;
  });
  const r = await practise(app, 'Last Train to Bay Ridge');
  await expect(r.getByRole('button', { name: app.t('Pause'), exact: true })).toHaveCount(0);
  await r.getByRole('button', { name: app.t('Play at {bpm} BPM, after a count-in', { bpm: 108 }) }).click();
  // Stage's count-in, then the first line lit.
  await expect(app.page.getByRole('dialog', { name: app.t('Count-in · {title}', { title: 'Last Train to Bay Ridge' }) })).toBeVisible();
  await expect(litLine(r)).toHaveAttribute('data-line', /^0:/, { timeout: 10_000 });
  // It moves on with the song: the second line about 4.4 s later (two bars at 108).
  await expect(litLine(r)).toHaveAttribute('data-line', '0:1', { timeout: 10_000 });
  await r.getByRole('button', { name: app.t('Stop'), exact: true }).click();
  await expect(r.locator('[data-follow-now]')).toHaveCount(0);
  await expect(r.getByRole('button', { name: app.t('Play at {bpm} BPM, after a count-in', { bpm: 108 }) })).toBeVisible();
});

test('Practice: synced lines are followed as they were tapped, not estimated', async ({ app }) => {
  test.slow();
  // The Chorus tapped unevenly: its second and third lines right after the first (beats 34, 36).
  await app.editDb((db) => {
    const song = (db.songs as { title: string; line_timing?: { at: number[] } }[]).find((s) => s.title === 'Ferry Lights')!;
    song.line_timing = { ...song.line_timing!, at: [0, 0, 8, 16, 24, 32, 32, 34, 36, 56] };
  });
  await serveTrack(app);
  await steadyClock(app);
  let r = await practise(app, 'Ferry Lights');
  await expect(r.getByRole('button', { name: app.t('Pause'), exact: true })).toBeVisible({ timeout: 20_000 });
  // 0:20: as tapped, the Chorus's third line; estimated (a line every two bars), its first, and
  // its third only from 0:27 on. So it is checked while the recording is still before 0:26.
  r = await seek(app, r, 'Ferry Lights', 20);
  await expect
    .poll(async () => ((await playedSeconds(app)) < 26 ? await litLine(r).getAttribute('data-line') : 'too late'), { timeout: 10_000 })
    .toBe('1:3');
  await inView(app, r, litLine(r));
});

test('@laptop Practice in Laptop pose: the mini player stays in view and takes taps, the Deck controls too', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-laptop', 'the Laptop pose');
  // Final simulator pass 12-18: the reader's controls on the Deck covered the mini player whole.
  await serveTrack(app);
  await steadyClock(app);
  const r = await practise(app, 'Ferry Lights');
  const player = app.page.locator('.bw-mini-player');
  await expect(player.getByRole('button', { name: app.t('Pause'), exact: true })).toBeVisible({ timeout: 20_000 });
  /** The element a tap at the middle of `l` reaches is `l` itself (or inside it). */
  const takesTaps = (l: Locator) =>
    l.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return b.width > 0 && b.bottom <= window.innerHeight && !!hit && el.contains(hit);
    });
  for (const name of [app.t('Pause'), app.t('Position')]) {
    const control = name === app.t('Pause') ? player.getByRole('button', { name, exact: true }) : player.getByRole('slider', { name });
    await expect.poll(() => takesTaps(control), { message: name }).toBe(true);
  }
  // The reader's own controls on the Deck are not covered by it.
  const sw = (await controls(app, r)).getByRole('switch', { name: app.t('Moving highlight') });
  await expect.poll(() => takesTaps(sw)).toBe(true);
  await player.getByRole('button', { name: app.t('Pause'), exact: true }).click();
  await expect(player.getByRole('button', { name: app.t('Play'), exact: true })).toBeVisible();
});
