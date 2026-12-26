import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';
import { cutText, largeText } from '../support/largeText';
import { caseShot, closeSheet, inMenus, leaveSong, openMySetup, playButton, playing, practise, pressPlay, seekTo, serveTrack, steadyClock } from '../support/practice';

/**
 * Practice follows the song (owner 12-18, "ok"). Since 2.0 Practice is the song's own page: Play counts
 * in and plays there, the line being sung and the chord being played light up and stay in view while the
 * recording plays, as Stage follows the band. With no recording the song is followed at its BPM.
 *
 * The demo's "Ferry Lights" plays the tempo test's track (bar 1 at 0:01, 120 BPM then 92 from 0:17)
 * with its lines synced (Sync lines): the Chorus starts on bar 9, at 0:17; its third sung line ("1:3")
 * on bar 13, at 0:27. At one tempo bar 13 would be at 0:25 (Codex 12-18 #11: the map is what's checked).
 */

const litLine = (page: Locator) => page.locator('[data-song-body] [data-line][data-follow-now]');
const lit = (page: Locator) => page.locator('[data-song-body] [data-follow-now]');
const countCard = (page: Locator) => page.locator('[data-song-count]').filter({ visible: true });

/** Where the recording is, as the page says it ("0:23 / 0:40"). */
async function playedSeconds(app: App): Promise<number> {
  const text = (await songPage(app).locator('[data-song-transport] [data-song-place] + span').textContent()) ?? '';
  const m = /(\d+):(\d\d)\s*\/\s*\d+:\d\d/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity;
}

/** The lit line sits inside what the page shows of the song (it scrolled there). */
async function inView(page: Locator, line: Locator) {
  const body = page.locator('[data-song-body]');
  await expect
    .poll(async () => {
      const b = await body.boundingBox();
      const l = await line.boundingBox();
      return !!b && !!l && l.y >= b.y - 1 && l.y + l.height <= b.y + b.height + 1;
    }, { timeout: 10_000 })
    .toBe(true);
}

/** My setup > Moving highlight. */
async function movingHighlight(app: App) {
  const sheet = await openMySetup(app);
  await sheet.getByRole('switch', { name: app.t('Moving highlight') }).click();
  await closeSheet(app);
}

test('@smoke Practice: the lyrics follow the recording, lit and in view, in every view', async ({ app }) => {
  test.slow();
  await serveTrack(app);
  await steadyClock(app);
  const page = await practise(app, 'Ferry Lights');
  await expect(litLine(page)).toHaveCount(1, { timeout: 10_000 });

  // Bar 13, past the tempo change: the Chorus's third sung line, lit and scrolled into view, at the
  // time the song's tempo map says.
  await seekTo(app, 12);
  await expect(litLine(page)).toHaveAttribute('data-line', '1:3', { timeout: 10_000 });
  expect(await playedSeconds(app)).toBeGreaterThanOrEqual(27);
  await inView(page, litLine(page));
  await app.check('practice, the recording followed');
  // Back to the Chorus's start: the 40 s file has room for the views below.
  await seekTo(app, 8);
  await expect(litLine(page)).toHaveAttribute('data-line', /^1:/, { timeout: 10_000 });

  // Each view: the words, the chords over them (the one being played lights too, as in Stage), the chart.
  await inMenus(app, (p) => p.getByRole('tablist', { name: app.t('Song view') }).getByRole('tab', { name: app.t('Lyrics'), exact: true }).click({ timeout: 3_000 }));
  const chords = page.locator('[data-main-row] [data-chords]');
  await inMenus(app, async () => {
    if ((await chords.getAttribute('aria-pressed')) !== 'true') await chords.click({ timeout: 3_000 });
  });
  await expect(litLine(page)).toHaveAttribute('data-line', /^1:/, { timeout: 5_000 });
  await expect(page.locator('[data-song-body] [data-follow-chord="now"]')).toHaveCount(1, { timeout: 5_000 });
  await inMenus(app, () => chords.click({ timeout: 3_000 }));
  await expect(litLine(page)).toHaveAttribute('data-line', /^1:/, { timeout: 5_000 });
  await seekTo(app, 8);
  await inMenus(app, (p) => p.getByRole('tab', { name: app.t('Chart'), exact: true }).click({ timeout: 3_000 }));
  await expect(page.locator('[data-structure-section="1"][data-follow-now]')).toBeVisible({ timeout: 5_000 });
  await expect(page.locator('[data-structure-section][data-follow-now] [data-follow-chord="now"]')).toHaveCount(1, { timeout: 5_000 });
  await inMenus(app, (p) => p.getByRole('tab', { name: app.t('Lyrics'), exact: true }).click({ timeout: 3_000 }));
  await seekTo(app, 8);

  // Pause: the place stays lit, still. (The reader put it out: now it is where Play goes on from.)
  await pressPlay(app);
  await expect(playButton(app)).toHaveAttribute('data-play', 'paused');
  const place = (await litLine(page).getAttribute('data-line'))!;
  await app.page.waitForTimeout(1500);
  await expect(litLine(page)).toHaveAttribute('data-line', place);
  await pressPlay(app);
  await playing(app);
  await expect(litLine(page)).toHaveCount(1);

  // The switch: off, nothing is lit; on again, it follows.
  await movingHighlight(app);
  await expect(lit(page)).toHaveCount(0);
  await seekTo(app, 4);
  await movingHighlight(app);
  await expect(litLine(page)).toHaveCount(1, { timeout: 10_000 });

  // Stop: back to the start, ready. Out of the page nothing plays and nothing is lit.
  await inMenus(app, (p) => p.locator('[data-song-transport]').getByRole('button', { name: app.t('Stop'), exact: true }).click({ timeout: 3_000 }));
  await expect(playButton(app)).toHaveAttribute('data-play', 'stopped');
  await leaveSong(app);
  await expect(app.page.locator('[data-song-body] [data-follow-now]')).toHaveCount(0);
});

test('Practice with no recording: Play counts in, then the song follows its BPM', async ({ app }) => {
  // "Last Train to Bay Ridge": 108 BPM, no recording. With no length its lines take two bars each
  // (with its 3:42 they spread over the whole song, a line every ~20 s).
  await app.editDb((db) => {
    const song = (db.songs as { title: string; duration_seconds?: number | null }[]).find((s) => s.title === 'Last Train to Bay Ridge')!;
    song.duration_seconds = null;
  });
  await openRepertoire(app);
  await openSong(app, 'Last Train to Bay Ridge');
  const page = songPage(app);
  await pressPlay(app);
  // The count at the bottom of the page (case 48), then the first line lit.
  await expect(countCard(page)).toContainText(app.t('Count-in · {bpm} BPM', { bpm: 108 }));
  await expect(litLine(page)).toHaveAttribute('data-line', /^0:/, { timeout: 10_000 });
  await playing(app);
  // It moves on with the song: the second line about 4.4 s later (two bars at 108).
  await expect(litLine(page)).toHaveAttribute('data-line', '0:1', { timeout: 10_000 });
});

test('Practice with no recording: Pause keeps the place, Play goes on from there, Stop goes back to the start @smoke', async ({ app }, info) => {
  test.slow();
  // A bar of 2 s, two bars a line: the place moves, and there is time to look at it.
  await app.editDb((db) => {
    const song = (db.songs as { title: string; bpm?: number; duration_seconds?: number | null }[]).find((s) => s.title === 'Last Train to Bay Ridge')!;
    Object.assign(song, { duration_seconds: null, bpm: 120 });
  });
  const page = await practise(app, 'Last Train to Bay Ridge');
  const button = playButton(app);
  const transport = page.locator('[data-song-transport]');
  await caseShot(app, info.project.name, 'pause-1-playing');
  await expect(litLine(page)).toHaveAttribute('data-line', '0:1', { timeout: 15_000 });
  // A line lights 0.3 s before its bar (LINE_LEAD_MS), and Pause keeps the bar being played: into that bar first.
  await app.page.waitForTimeout(600);
  await pressPlay(app);
  await expect(button).toHaveAttribute('data-play', 'paused');
  // Where it is, in words, and the same on the button.
  const words = ((await transport.locator('[data-song-place]').textContent()) ?? '').trim();
  expect(words).toMatch(/\d/);
  await expect(button).toHaveAccessibleName(app.t('Play from {place}', { place: words }));
  // The place stays lit and in view, and nothing moves while it waits.
  // (Which line: a slow computer may bring the tap when the next one is already on.)
  const place = (await litLine(page).getAttribute('data-line'))!;
  const lines = await page.locator('[data-song-body] [data-line]').evaluateAll((els) => els.map((e) => e.getAttribute('data-line')));
  expect(lines.indexOf(place)).toBeGreaterThan(0);
  await expect(litLine(page)).toBeInViewport();
  await app.page.waitForTimeout(2500);
  await expect(litLine(page)).toHaveAttribute('data-line', place);
  // Both ways to go on are whole on the screen, one of each. (Stop took the place of From the top.)
  const stop = transport.getByRole('button', { name: app.t('Stop'), exact: true });
  for (const b of [button, stop]) {
    await expect(b).toHaveCount(1);
    await expect(b).toBeInViewport({ ratio: 1 });
  }
  await app.check('Practice, paused at the BPM');
  await caseShot(app, info.project.name, 'pause-2-paused');

  await button.click();
  await expect(countCard(page)).toBeVisible();
  await expect(litLine(page)).toHaveAttribute('data-line', place);
  await caseShot(app, info.project.name, 'pause-3-counting-in');
  // On from there: the lines after it, not the first again.
  await expect.poll(async () => lines.indexOf(await litLine(page).getAttribute('data-line')), { timeout: 15_000 }).toBeGreaterThan(lines.indexOf(place));

  await inMenus(app, () => stop.click({ timeout: 3_000 }));
  await expect(button).toHaveAttribute('data-play', 'stopped');
  // With the count-in off (My setup) it starts at once.
  const setup = await openMySetup(app);
  await setup.getByRole('tablist', { name: app.t('Count-in') }).getByRole('tab').first().click();
  await closeSheet(app);
  await pressPlay(app);
  await playing(app);
  await expect(countCard(page)).toHaveCount(0);
  await expect(litLine(page)).toHaveAttribute('data-line', '0:0', { timeout: 15_000 });
  // The song starts 0.7 s after the tap (START_LEAD_MS): before that there is no place to keep.
  await app.page.waitForTimeout(1500);
  await pressPlay(app);
  await expect(button).toHaveAttribute('data-play', 'paused');
  await expect(litLine(page)).toBeInViewport({ ratio: 1 });
  await caseShot(app, info.project.name, 'pause-5-paused-count-in-off');

  // The words at 200%: where it is paused, and both ways to go on, read whole.
  await largeText(app);
  expect(await cutText(transport)).toEqual([]);
  await expect(stop).toBeInViewport({ ratio: 1 });
  await expect(button).toBeInViewport({ ratio: 1 });
  await caseShot(app, info.project.name, 'pause-4-text-200');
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
  const page = await practise(app, 'Ferry Lights');
  // Bar 10, 0:20: as tapped, the Chorus's third line; estimated (a line every two bars), its first, and
  // its third only from 0:27 on. So it is checked while the recording is still before 0:26.
  await seekTo(app, 9);
  await expect
    .poll(async () => ((await playedSeconds(app)) < 26 ? await litLine(page).getAttribute('data-line') : 'too late'), { timeout: 10_000 })
    .toBe('1:3');
  await inView(page, litLine(page));
});

test('@laptop Practice in Laptop pose: the controls stay in view on the Deck and take taps', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-laptop', 'the Laptop pose');
  // Final simulator pass 12-18: the reader's controls on the Deck covered the mini player whole. On the
  // song page there is one player, its own; every control of it answers.
  await serveTrack(app);
  await steadyClock(app);
  const page = await practise(app, 'Ferry Lights');
  await expect(app.page.getByRole('region', { name: app.t('Now playing') })).toHaveCount(0);
  /** The element a tap at the middle of `l` reaches is `l` itself (or inside it). */
  const takesTaps = (l: Locator) =>
    l.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      return b.width > 0 && b.bottom <= window.innerHeight && !!hit && el.contains(hit);
    });
  const transport = page.locator('[data-song-transport]');
  for (const [name, control] of [
    ['Pause', playButton(app)],
    ['Position', transport.getByRole('slider', { name: app.t('Position') })],
    ['Stop', transport.getByRole('button', { name: app.t('Stop'), exact: true })],
    ['My setup', page.getByRole('button', { name: app.t('My setup'), exact: true })],
  ] as const) {
    await expect.poll(() => takesTaps(control), { message: name }).toBe(true);
  }
  await playButton(app).click();
  await expect(playButton(app)).toHaveAttribute('data-play', 'paused');
});
