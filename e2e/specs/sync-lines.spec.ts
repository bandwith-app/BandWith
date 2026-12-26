import { fileURLToPath } from 'node:url';
import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { escapeRe } from '../support/flows';
import { cutText, largeText } from '../support/largeText';
import { openReadyRow, openLiveSteps, openRepertoire, openSong, saveSongSection } from '../support/songs';

/**
 * Sync lines (docs/plans/live-ready-songs.md §5, part 3): in the song form,
 * in Tempo & track, an admin taps along with the song's track when each line
 * starts (Undo, Back 5 s), or gives the bars each line lasts; Save writes
 * songs.line_timing. When the words change, "Ready for Live" asks for a new
 * sync. The demo's "Ferry Lights" plays the tempo test's track (8 bars at
 * 120, then 8 at 92; bar 1 at 1 s).
 */

const SHOTS = fileURLToPath(new URL('../.results/shots/', import.meta.url));

async function liveV2(app: App) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
  await silentTrack(app);
}

/** 40 s of silence as WAV: the browsers under test can't all play the demo's AAC track; only its clock matters here. */
function silentWav(seconds: number, rate = 8000): Buffer {
  const data = seconds * rate * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(data, 40);
  return b;
}

async function silentTrack(app: App) {
  const body = silentWav(40);
  // Served with byte ranges, as Storage serves the real track: a phone's browser only seeks in a file it can fetch by range.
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

async function fitsScreen(app: App, el: Locator, what: string) {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  const vp = app.page.viewportSize()!;
  expect(box.x, `${what}: inside the screen`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${what}: inside the screen`).toBeLessThanOrEqual(vp.width + 1);
}

/** Repertoire → the song's page → its Editor on Timing, where Lyrics timing is (block 3). */
async function editDetails(app: App, title: string) {
  await openRepertoire(app);
  await openLiveSteps(app, title);
}

/** The screen's track has loaded far enough to be moved anywhere in it. */
async function trackReady(app: App) {
  await expect
    .poll(() => app.page.evaluate(() => {
      const a = document.querySelector('audio');
      return a && a.seekable.length ? a.seekable.end(0) : 0;
    }), { timeout: 20_000 })
    .toBeGreaterThan(30);
}

/** Moves the track to `s` seconds (again, until it is there). */
async function seek(app: App, s: number) {
  await expect
    .poll(() => app.page.evaluate((v) => {
      const a = document.querySelector('audio')!;
      if (Math.abs(a.currentTime - v) > 0.02) a.currentTime = v;
      return a.currentTime;
    }, s))
    .toBeCloseTo(s, 1);
}

const syncRow = (app: App) => app.page.locator('[data-editor-step="timing"] button').filter({ visible: true });
const syncSheet = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Lyrics timing'))) }).filter({ visible: true });
/** Back to Home with the app read again. */
const home = (app: App) => app.editDb(() => {});
/** Done with the lines: the row says how they are timed; the song's Save writes them. */
async function kept(app: App, sheet: Locator, how: string) {
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(syncRow(app)).toContainText(how);
  await saveSongSection(app);
}

test('@smoke tap along with the track: every line tapped, saved on the song in ticks from bar 1', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await editDetails(app, 'Ferry Lights');
  const row = syncRow(app);
  await expect(row).toContainText(app.t('Estimated from the song’s length.'));
  await fitsScreen(app, row, 'Sync lines row');
  await row.click();
  await app.settle();
  const sheet = syncSheet(app);
  await expect(sheet).toBeVisible();
  const tap = sheet.locator('[data-sync-tap]');
  await expect(tap).toBeEnabled();
  await expect(tap).toContainText('Ferry lights across the water');
  await fitsScreen(app, tap, 'Tap button');
  // The track is there: wait for its length, then move it to each line and tap.
  await trackReady(app);
  const at = (s: number) => seek(app, s);
  const beat92 = 60 / 92;
  const taps = [1, 5, 9, 13, 17, 17 + 8 * beat92, 17 + 16 * beat92, 17 + 24 * beat92];
  // A slip, taken back with Undo.
  await at(3);
  await tap.click();
  await sheet.getByRole('button', { name: app.t('Undo'), exact: true }).click();
  for (const s of taps) {
    await at(s);
    await tap.click();
  }
  // On the Duo in Laptop pose the lines (and their count) are on the Display, outside the controls' dialog.
  await expect(app.page.getByText(app.t('{done} of {total} lines', { done: 8, total: 8 })).filter({ visible: true })).toBeVisible();
  await app.check('Sync lines: every line tapped');
  await kept(app, sheet, app.t('Synced: tapped along with the track'));
  await expect
    .poll(async () => {
      const t = (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing as { mode: string; at: number[] } | null;
      return t ? [t.mode, ...t.at.map((x) => Math.round(x))] : null;
    })
    .toEqual(['tap', 0, 0, 8, 16, 24, 32, 32, 40, 48, 56]);
});

/** Owner, 12-22: every line lights a touch too early or too late, and I move them all together. */
test('@smoke Move all lines: the line lit follows, Save moves every line by the same time', async ({ app }, info) => {
  await liveV2(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await editDetails(app, 'Ferry Lights');
  // Timed on the track first: a line every 4 s.
  await syncRow(app).click();
  await app.settle();
  const sheet = syncSheet(app);
  await trackReady(app);
  for (let i = 0; i < 8; i++) {
    await seek(app, 2 + i * 4);
    await sheet.locator('[data-sync-tap]').click();
  }
  await kept(app, sheet, app.t('Synced: tapped along with the track'));
  const starts = async () => ((await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing as { at: number[] } | null)?.at ?? [];
  await expect.poll(async () => (await starts())?.length).toBeGreaterThan(0);
  const before = await starts();

  await home(app);
  await editDetails(app, 'Ferry Lights');
  await syncRow(app).click();
  await app.settle();
  await trackReady(app);
  const panel = sheet.locator('[data-move-lines]');
  const later = panel.getByRole('button', { name: app.t('All lines {s} s later', { s: 0.5 }), exact: true });
  await later.scrollIntoViewIfNeeded();
  await fitsScreen(app, later, '0.5 s later');
  await seek(app, 5.9);
  const lit = panel.locator('[data-move-lit]');
  const second = await lit.textContent();
  await later.click();
  await expect(lit).not.toHaveText(second ?? '');
  await panel.getByRole('button', { name: app.t('All lines {s} s earlier', { s: 0.1 }), exact: true }).click();
  await expect(panel.locator('[data-move-shift]')).toHaveText(app.t('{s} s later than before. Save to keep it.', { s: 0.4 }));
  await app.check('Move all lines');
  await app.page.screenshot({ path: `${SHOTS}move-lines-${info.project.name}.png` });
  // Text at twice its size: every button and note still whole.
  await largeText(app);
  await app.settle();
  expect(await cutText(panel)).toEqual([]);
  // And every one can be reached: nothing over it, enough room left.
  for (const b of await panel.getByRole('button').all()) await b.click({ trial: true });
  await panel.locator('[data-move-lit]').scrollIntoViewIfNeeded();
  expect(await panel.locator('[data-move-lit]').evaluate((e) => {
    const b = e.getBoundingClientRect();
    return e.contains(document.elementFromPoint(b.left + 4, b.top + b.height / 2));
  }), 'the line lit can be read').toBe(true);
  await app.page.screenshot({ path: `${SHOTS}move-lines-large-${info.project.name}.png` });
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await saveSongSection(app);
  // The same 0.4 s for all: more beats where the track is at 120 BPM, fewer where it slows to 92.
  await expect.poll(async () => (await starts())[0]).not.toBe(before[0]);
  const after = await starts();
  expect(after[0] - before[0]).toBeCloseTo((0.4 * 120) / 60, 1);
  expect(after[after.length - 1] - before[before.length - 1]).toBeCloseTo((0.4 * 92) / 60, 1);
});

/**
 * In view as the screen opens, with no scrolling (hub review of #453 on the
 * Duo): inside the screen and not covered (its centre hits the element
 * itself: not clipped by a scrolled sheet, not under the Duo rail).
 */
async function inViewAsOpened(el: Locator, what: string) {
  const r = await el.evaluate((e) => {
    const b = e.getBoundingClientRect();
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return {
      inside: b.width > 0 && b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1,
      shown: !!hit && (hit === e || e.contains(hit)),
    };
  });
  expect(r, `${what}: in view without scrolling`).toEqual({ inside: true, shown: true });
}

test('@smoke the screen opens with Play, the TAP card, Back 5 s, Undo and Done in view, without scrolling (hub, #453)', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await editDetails(app, 'Ferry Lights');
  await syncRow(app).click();
  await app.settle();
  const sheet = syncSheet(app);
  await expect(sheet).toBeVisible();
  await trackReady(app);
  await app.settle();
  await inViewAsOpened(sheet.getByRole('button', { name: app.t('Play'), exact: true }), 'Play');
  await inViewAsOpened(sheet.locator('[data-sync-tap]'), 'TAP card');
  await inViewAsOpened(sheet.getByRole('button', { name: app.t('Back 5 s'), exact: true }), 'Back 5 s');
  await inViewAsOpened(sheet.getByRole('button', { name: app.t('Undo'), exact: true }), 'Undo');
  await inViewAsOpened(sheet.getByRole('button', { name: app.t('Done'), exact: true }), 'Done');
  // One tap: the next line comes into view in the list, and the controls stay where they are.
  await sheet.locator('[data-sync-tap]').click();
  await inViewAsOpened(sheet.locator('[data-sync-tap]'), 'TAP card after a tap');
  await inViewAsOpened(sheet.getByRole('button', { name: app.t('Play'), exact: true }), 'Play after a tap');
  await app.check('Sync lines: the controls in view as it opens');
});

/** Reached by scrolling: brought into view as a finger would, then on screen and not under the pinned controls, the footer or the rail. */
async function reachable(el: Locator, what: string) {
  await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await expect
    .poll(() => el.evaluate((e) => {
      const b = e.getBoundingClientRect();
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return b.width > 0 && b.top >= 0 && b.bottom <= innerHeight + 1 && !!hit && (hit === e || e.contains(hit));
    }), { message: `${what}: reached by scrolling` })
    .toBe(true);
}

test('@smoke Start over and Tap along / Bars per line can be scrolled into view, on every screen (hub, 2nd review of #453)', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await editDetails(app, 'Ferry Lights');
  await syncRow(app).click();
  await app.settle();
  const sheet = syncSheet(app);
  await trackReady(app);
  await app.settle();
  await reachable(sheet.getByRole('button', { name: app.t('Start over'), exact: true }), 'Start over');
  await reachable(sheet.getByRole('tab', { name: app.t('Bars per line'), exact: true }), 'Bars per line');
  await reachable(sheet.getByRole('tab', { name: app.t('Tap along'), exact: true }), 'Tap along');
});

test('@smoke a track that can’t be played: the screen opens on bars per line, the tabs and the message in view, no tap controls (hub, 2nd review of #453)', async ({ app }) => {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
  // An unsupported file, or offline without the setlist's pack: a real phone gets here too.
  await app.page.route('**/hudson-line-track.m4a', (route) => route.fulfill({ status: 200, contentType: 'audio/x-unknown', body: Buffer.from('not a track') }));
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await editDetails(app, 'Ferry Lights');
  await syncRow(app).click();
  await app.settle();
  const sheet = syncSheet(app);
  const bars = sheet.getByRole('tab', { name: app.t('Bars per line'), exact: true });
  await expect(bars).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
  await app.settle();
  await expect(sheet.locator('[data-sync-tap]')).toHaveCount(0);
  for (const name of ['Play', 'Back 5 s', 'Undo', 'Start over']) await expect(sheet.getByRole('button', { name: app.t(name), exact: true })).toHaveCount(0);
  await inViewAsOpened(bars, 'Bars per line');
  await inViewAsOpened(sheet.getByRole('tab', { name: app.t('Tap along'), exact: true }), 'Tap along');
  const message = app.page.getByText(app.t('The track can’t be played here. Use bars per line instead.')).filter({ visible: true });
  await inViewAsOpened(message, 'the message');
  await inViewAsOpened(sheet.getByRole('button', { name: app.t('Done'), exact: true }), 'Done');
  await reachable(sheet.getByRole('button', { name: app.t('More bars'), exact: true }).first(), 'More bars');
  await app.check('Sync lines: a track that can’t be played');
});

test('Back 5 s moves the track back and drops the lines tapped after it', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { line_timing: null });
  });
  await editDetails(app, 'Ferry Lights');
  await syncRow(app).click();
  await app.settle();
  const sheet = syncSheet(app);
  const tap = sheet.locator('[data-sync-tap]');
  await trackReady(app);
  for (const s of [1, 5, 9]) {
    await seek(app, s);
    await tap.click();
  }
  await expect(sheet.getByText(app.t('{done} of {total} lines', { done: 3, total: 8 }))).toBeVisible();
  await seek(app, 9.5);
  await sheet.getByRole('button', { name: app.t('Back 5 s'), exact: true }).click();
  await expect(sheet.getByText(app.t('{done} of {total} lines', { done: 1, total: 8 }))).toBeVisible();
  await expect(tap).toContainText('Staten Island fading slow');
});

test('no track: bars per line, saved on the song', async ({ app }) => {
  await liveV2(app);
  await editDetails(app, 'Paper Boats');
  const row = syncRow(app);
  await expect(row).toContainText(app.t('Estimated from the song’s length.'));
  await row.click();
  await app.settle();
  const sheet = syncSheet(app);
  await expect(sheet.locator('[data-sync-tap]')).toHaveCount(0);
  const more = sheet.getByRole('button', { name: app.t('More bars'), exact: true });
  await expect(more).toHaveCount(6);
  await fitsScreen(app, more.first(), 'More bars');
  await more.first().click();
  await app.check('Sync lines: bars per line');
  await kept(app, sheet, app.t('Synced: bars per line'));
  await expect.poll(async () => ((await app.readDb()).songs.find((s) => s.title === 'Paper Boats')!.line_timing as { mode?: string } | null)?.mode).toBe('bars');
});

test('@smoke the words changed after a sync: Ready for Live asks for a new one', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Ferry Lights')!;
    song.lyrics = `${song.lyrics}\nOne more time around`;
  });
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  const row = await openReadyRow(app);
  await expect(row).toContainText(app.t('1 thing to fix'));
  await row.click();
  await app.settle();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Ready for Live'))) }).filter({ visible: true });
  await expect(sheet).toContainText(app.t('Lines need a new sync: the words changed.'));
  await expect(sheet).toContainText(app.t('Time the lyrics again, under Lyrics timing.'));
  await app.check('Ready for Live: lines need a new sync');
  // The fix opens its exact step: Lyrics timing, in the editor's Tempo & track.
  await sheet.getByRole('button', { name: app.t('Time the lyrics again, under Lyrics timing.') }).click();
  await app.settle();
  await expect(syncRow(app)).toBeFocused();
  await expect(syncRow(app)).toBeInViewport({ ratio: 0.99 });
  await app.check('Editor Timing: Lyrics timing in view');
});

test.describe('as a member', () => {
  test.use({ role: 'member' });

  test('no Lyrics timing tool on the song page', async ({ app }) => {
    await liveV2(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await expect(app.page.locator('[data-editor-step="timing"]')).toHaveCount(0);
  });
});
