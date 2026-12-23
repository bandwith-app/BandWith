import type { Locator } from '@playwright/test';
import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';
import { cutText, largeText } from '../support/largeText';
import { caseShot, serveTrack, steadyClock } from '../support/practice';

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
 * Moves the recording to `s` seconds with the bar of the player in the reader (case 47: Practice
 * has its player inside the reader, on every screen). Returns the reader.
 */
async function seek(app: App, r: Locator, _title: string, s: number): Promise<Locator> {
  const player = r.getByTestId('practice-player');
  const bar = player.getByRole('slider', { name: app.t('Position') });
  const pause = player.getByRole('button', { name: app.t('Pause'), exact: true });
  await expect.poll(async () => Number((await bar.getAttribute('max')) ?? 0), { timeout: 20_000 }).toBeGreaterThan(30);
  await bar.fill(String(s));
  // A slow runner may have let the recording reach its end meanwhile: it plays again from the bar.
  if (!(await pause.isVisible())) await player.getByRole('button', { name: app.t('Play'), exact: true }).click();
  return r;
}


/** Where the recording is, as the reader's player shows it ("0:23 / 0:40"). */
async function playedSeconds(app: App): Promise<number> {
  const text = (await app.page.locator('.bw-practice-player').textContent()) ?? '';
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

test('Practice with no recording: Play counts in, then the song follows its BPM', async ({ app }) => {
  // "Last Train to Bay Ridge": 108 BPM, no recording. With no length its lines take two bars each
  // (with its 3:42 they spread over the whole song, a line every ~20 s).
  await app.editDb((db) => {
    const song = (db.songs as { title: string; duration_seconds?: number | null }[]).find((s) => s.title === 'Last Train to Bay Ridge')!;
    song.duration_seconds = null;
  });
  const r = await practise(app, 'Last Train to Bay Ridge');
  await expect(r.getByRole('button', { name: app.t('Pause'), exact: true })).toHaveCount(0);
  await r.getByRole('button', { name: app.t('Play at {bpm} BPM, after a count-in', { bpm: 108 }) }).click();
  // The count-in strip at the top of the reader (case 48), then the first line lit.
  await expect(r.getByTestId('practice-countin')).toBeVisible();
  await expect(litLine(r)).toHaveAttribute('data-line', /^0:/, { timeout: 10_000 });
  // It moves on with the song: the second line about 4.4 s later (two bars at 108).
  await expect(litLine(r)).toHaveAttribute('data-line', '0:1', { timeout: 10_000 });
});

test('Practice with no recording: Pause keeps the place, Resume goes on from there, From the top starts over @smoke', async ({ app }, info) => {
  test.slow();
  // A bar of 2 s, two bars a line: the place moves, and there is time to look at it.
  await app.editDb((db) => {
    const song = (db.songs as { title: string; bpm?: number; duration_seconds?: number | null }[]).find((s) => s.title === 'Last Train to Bay Ridge')!;
    Object.assign(song, { duration_seconds: null, bpm: 120 });
  });
  const r = await practise(app, 'Last Train to Bay Ridge');
  const button = r.locator('[data-practice-tempo]');
  await r.getByRole('button', { name: app.t('Play at {bpm} BPM, after a count-in', { bpm: 120 }) }).click();
  await expect(button).toHaveAttribute('data-practice-tempo', 'pause', { timeout: 15_000 });
  await caseShot(app, info.project.name, 'pause-1-playing');
  await expect(litLine(r)).toHaveAttribute('data-line', '0:1', { timeout: 15_000 });
  // A line lights 0.3 s before its bar (LINE_LEAD_MS), and Pause keeps the bar being played: into that bar first.
  await app.page.waitForTimeout(600);
  await r.getByRole('button', { name: app.t('Pause'), exact: true }).click();
  const paused = r.getByTestId('practice-paused');
  await expect(paused).toContainText(app.t('Paused'));
  await expect(paused).toContainText(/\d/);
  await expect(button).toHaveAccessibleName(app.t('Resume'));
  // The place stays lit and in view, and nothing moves while it waits.
  // (Which line: a slow computer may bring the tap when the next one is already on.)
  const place = (await litLine(r).getAttribute('data-line'))!;
  const lines = await r.locator('[data-line]').evaluateAll((els) => els.map((e) => e.getAttribute('data-line')));
  expect(lines.indexOf(place)).toBeGreaterThan(0);
  await expect(litLine(r)).toBeInViewport();
  await app.page.waitForTimeout(2500);
  await expect(litLine(r)).toHaveAttribute('data-line', place);
  // Both ways to go on are whole on the screen, one of each.
  for (const b of [button, paused.getByRole('button', { name: app.t('From the top'), exact: true })]) {
    await expect(b).toHaveCount(1);
    await expect(b).toBeInViewport({ ratio: 1 });
  }
  await app.check('Practice, paused at the BPM');
  await caseShot(app, info.project.name, 'pause-2-paused');

  await button.click();
  await expect(r.getByTestId('practice-countin')).toBeVisible();
  await expect(paused).toHaveCount(0);
  await expect(litLine(r)).toHaveAttribute('data-line', place);
  await caseShot(app, info.project.name, 'pause-3-counting-in');
  // On from there: the lines after it, not the first again.
  await expect.poll(async () => lines.indexOf(await litLine(r).getAttribute('data-line')), { timeout: 15_000 }).toBeGreaterThan(lines.indexOf(place));

  await r.getByRole('button', { name: app.t('Pause'), exact: true }).click();
  await expect(paused).toBeVisible();
  await app.page.waitForTimeout(500);
  await paused.getByRole('button', { name: app.t('From the top'), exact: true }).click();
  await expect(r.getByTestId('practice-countin')).toBeVisible();
  // With the count-in off it starts at once; paused, the choice to switch it back on is there too.
  await r.getByRole('button', { name: app.t('Count-in off'), exact: true }).click();
  await expect(litLine(r)).toHaveAttribute('data-line', '0:0', { timeout: 15_000 });
  await expect(button).toHaveAttribute('data-practice-tempo', 'pause', { timeout: 15_000 });
  // The song starts 0.7 s after the tap (START_LEAD_MS): before that there is no place to keep.
  await app.page.waitForTimeout(1500);
  await button.click();
  await expect(paused).toBeVisible();
  await expect(r.getByTestId('practice-countin')).toBeVisible();
  // Two strips, and still the lit line under them.
  await expect(litLine(r)).toBeInViewport({ ratio: 1 });
  await caseShot(app, info.project.name, 'pause-5-paused-count-in-off');

  // The words at 200%: where it is paused, and both ways to go on, read whole.
  await largeText(app);
  expect(await cutText(paused)).toEqual([]);
  // The count-in's choices wrap inside their box.
  const out = await r.getByTestId('practice-countin').evaluate((box) => {
    const side = box.getBoundingClientRect().right;
    return Array.from(box.querySelectorAll('button')).filter((b) => b.getBoundingClientRect().right > side).map((b) => b.textContent);
  });
  expect(out).toEqual([]);
  await expect(paused.getByRole('button', { name: app.t('From the top'), exact: true })).toBeInViewport({ ratio: 1 });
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

test('@laptop Practice in Laptop pose: the reader’s player stays in view and takes taps, the Deck controls too', async ({ app }) => {
  test.skip(test.info().project.name !== 'duo-laptop', 'the Laptop pose');
  // Final simulator pass 12-18: the reader's controls on the Deck covered the mini player whole.
  await serveTrack(app);
  await steadyClock(app);
  const r = await practise(app, 'Ferry Lights');
  const player = app.page.locator('.bw-practice-player');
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
