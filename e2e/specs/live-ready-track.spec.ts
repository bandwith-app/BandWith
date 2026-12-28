import { test, expect, type App } from '../fixtures';
import type { Locator } from '@playwright/test';
import { escapeRe } from '../support/flows';
import { openLiveSteps, openReadyRow, openRepertoire, openSong, openSongEditor, saveSongSection, songEditor, songPage } from '../support/songs';

/**
 * Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6): suggestions
 * when a track is attached, all worked out on the device.
 * - Find the tempo: it hears a count-in and puts bar 1 where
 *   the band comes in; the admin uses it, checks it and saves it.
 * - BPM: a recording just picked for a song with no BPM gives it, before it is saved.
 * - Sections on this track (D4, migration 215): a cut track's sections are
 *   marked in the song form; Ready to play then checks their length.
 * The demo's "Ferry Lights" plays the tempo test's track.
 */

const RATE = 11025;

/** A mono 16-bit WAV of `seconds`, each sample from `at(t)`. */
function wav(seconds: number, at: (t: number) => number): Buffer {
  const n = Math.round(seconds * RATE);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, at(i / RATE))) * 32000), 44 + i * 2);
  return b;
}

/** A 20 ms tick at `t0` (a stick, a click). */
const tick = (t: number, t0: number) => (t >= t0 && t < t0 + 0.02 ? 0.8 * Math.sin(2 * Math.PI * 1500 * t) * (1 - (t - t0) / 0.02) : 0);

/** 4 sticks at 120 (0.5 s apart from 0.5 s), then the band from 2.5 s, loud and steady with a beat on each 0.5 s. */
const countInTrack = () =>
  wav(14, (t) => {
    if (t < 2.5) return [0.5, 1, 1.5, 2].reduce((s, t0) => s + tick(t, t0), 0);
    const beat = (t - 2.5) % 0.5;
    const accent = beat < 0.05 ? 1 - beat / 0.05 : 0;
    return 0.25 * (Math.sin(2 * Math.PI * 110 * t) + Math.sin(2 * Math.PI * 220 * t) * 0.6 + Math.sin(2 * Math.PI * 330 * t) * 0.4) + 0.3 * accent * Math.sin(2 * Math.PI * 80 * t);
  });

/** A click at 120 for 10 s: what a recording with a clear beat sounds like to the BPM finder. */
const clickTrack = () => wav(10, (t) => tick(t, Math.floor(t * 2) / 2));

/** The demo's track, replaced by `body` (served with byte ranges, as Storage serves it). */
async function serveTrack(app: App, body: Buffer) {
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

async function liveV2(app: App) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
}

async function fitsScreen(app: App, el: Locator, what: string) {
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  const vp = app.page.viewportSize()!;
  expect(box.x, `${what}: inside the screen`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${what}: inside the screen`).toBeLessThanOrEqual(vp.width + 1);
}

/** Back to Home with the app read again (a song page or the form may still be open on a phone). */
const home = (app: App) => app.editDb(() => {});

/** Repertoire → the song's page → its Editor on Timing, where the steps on the recording are (block 3). */
async function editDetails(app: App, title: string) {
  await openRepertoire(app);
  await openLiveSteps(app, title);
}

/** Named for the file they are on: the recording, or the track the band plays over. */
const partsSheet = (app: App) => app.page.getByRole('dialog', { name: new RegExp(`${escapeRe(app.t('Song parts on the recording'))}|${escapeRe(app.t('Song parts on the track'))}`) }).filter({ visible: true });
const dialog = (app: App, name: string) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t(name))) }).filter({ visible: true });

test('@smoke bar 1 found in the track: the count-in is heard, bar 1 set where the band comes in, and saved', async ({ app }) => {
  await liveV2(app);
  await serveTrack(app, countInTrack());
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { first_downbeat_ms: null, tempo_map: null });
  });
  await editDetails(app, 'Ferry Lights');
  const editor = songEditor(app);
  const card = editor.locator('[data-tempo-card]');
  await card.getByRole('button', { name: app.t('Find the tempo'), exact: true }).click();
  // The BPM heard is the one the song has: nothing to choose between, bar 1 is only added to it.
  await expect(card.locator('[data-found]')).toBeVisible({ timeout: 20_000 });
  await expect(card.locator('[data-choice]')).toHaveCount(0);
  await fitsScreen(app, card.locator('[data-found]'), 'What was found');
  const one = editor.getByRole('slider', { name: app.t('Bar 1 in the recording') });
  await one.scrollIntoViewIfNeeded();
  const bar1 = async () => Number(await one.getAttribute('aria-valuenow'));
  expect(Math.abs((await bar1()) - 2500), 'bar 1 where the band comes in').toBeLessThanOrEqual(70);
  await app.check('Tempo & track: bar 1 found in the track');
  const at = await bar1();
  const row = async () => (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!;
  // Nothing is written before the song's Save.
  expect((await row()).first_downbeat_ms).toBeNull();
  await saveSongSection(app);
  await expect.poll(async () => (await row()).first_downbeat_ms as number | null).toBe(at);
  expect((await row()).bpm).toBe(120);
});

test('@smoke another tempo is heard than the song has: both are shown, and nothing changes until one is chosen', async ({ app }) => {
  await liveV2(app);
  await serveTrack(app, countInTrack());
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { bpm: 104, first_downbeat_ms: null, tempo_map: null });
  });
  await editDetails(app, 'Ferry Lights');
  const editor = songEditor(app);
  const card = editor.locator('[data-tempo-card]');
  await card.getByRole('button', { name: app.t('Find the tempo'), exact: true }).click();
  const heard = card.locator('[data-choice="choice-120"]');
  await expect(heard).toBeVisible({ timeout: 20_000 });
  await expect(card.locator('[data-choice="now"]')).toBeVisible();
  await expect(editor.getByLabel('BPM', { exact: true })).toHaveValue('104');
  await fitsScreen(app, heard, 'The tempo heard');
  await app.check('Tempo & track: two ways to choose from');
  await heard.getByRole('button', { name: app.t('Use {bpm} BPM', { bpm: 120 }) }).click();
  await expect(card.locator('[data-found]')).toBeVisible();
  await expect(editor.getByLabel('BPM', { exact: true })).toHaveValue('120');
  await saveSongSection(app);
  await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.bpm).toBe(120);
});

test('a recording just picked for a song with no BPM: Find the tempo listens to it, Save keeps it', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Paper Boats')!, { bpm: null });
  });
  await openRepertoire(app);
  const sheet = await openSongEditor(app, 'Paper Boats', 'Easy');
  await sheet.locator('input[data-files-input]').setInputFiles({ name: 'paper-boats-take.wav', mimeType: 'audio/wav', buffer: clickTrack() });
  await app.settle();
  // Offered right by the BPM: it opens Tempo & track and listens.
  await sheet.getByRole('button', { name: app.t('Find the tempo'), exact: true }).first().click();
  const card = sheet.locator('[data-tempo-card]');
  // A bare click can be counted in more than one way: then the likely one comes first.
  const first = card.locator('[data-choose] [data-choice="choice-120"]');
  await expect(card.locator('[data-found]').or(first)).toBeVisible({ timeout: 20_000 });
  if (await first.count()) await first.getByRole('button', { name: app.t('Use {bpm} BPM', { bpm: 120 }) }).click();
  await expect(card.locator('[data-found]')).toBeVisible();
  await app.check('Editor: BPM from the recording');
  await saveSongSection(app);
  await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Paper Boats')!.bpm).toBe(120);
});

test('@smoke a cut track: its parts marked on the song page, Ready to play checks their length and asks to sync the lines again', async ({ app }) => {
  await liveV2(app);
  // The track is a cut: 12 s, the verse only (the song as written is 2 sections, 32 s).
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { duration_seconds: 12, track_arrangement: null });
  });
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  const ready = await openReadyRow(app);
  await ready.click();
  await app.settle();
  const before = dialog(app, 'Ready to play');
  await expect(before).toContainText(app.t('The track looks much shorter than the lyrics (a cut version?).'));
  await expect(before).toContainText(app.t('Mark the song parts this track plays, under Song parts on the recording.'));
  // The fix opens its exact step in the song's editor.
  await before.getByRole('button', { name: app.t('Mark the song parts this track plays, under Song parts on the recording.') }).click();
  await app.settle();
  const row = songPage(app).locator('[data-editor-step="parts"] button');
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport({ ratio: 0.99 });
  await expect(row).toContainText(app.t('As written'));
  await fitsScreen(app, row, 'Song parts on the recording row');
  await row.click();
  await app.settle();
  const sheet = partsSheet(app);
  await expect(sheet).toContainText(app.t('The sections this track plays, in its order. The screens follow them and the track still plays.'));
  const order = sheet.getByRole('list', { name: app.t('Order') });
  await order.getByRole('button', { name: app.t('Remove {name}', { name: 'Chorus' }) }).click();
  await app.check('Song parts on the recording: the verse only');
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await expect(row).toContainText('Verse');
  // Ferry Lights was tapped along the whole track: a cut needs bars per line.
  await expect(songPage(app).locator('[data-editor-step="timing"]')).toContainText(app.t('Tapped along the whole track: it now plays only some sections.'));
  await saveSongSection(app);
  await expect
    .poll(async () => {
      const a = (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.track_arrangement as { audio?: string; order?: { label: string }[] } | null;
      return a ? [typeof a.audio, ...(a.order ?? []).map((e) => e.label)] : null;
    })
    .toEqual(['string', 'Verse']);
});

test('Ready to play on a cut track with its sections marked: the length is checked on them', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Ferry Lights')!;
    Object.assign(song, { duration_seconds: 12, line_timing: null });
  });
  // Mark the verse on the song page, so the stored value is the app's own.
  await editDetails(app, 'Ferry Lights');
  await songEditor(app).locator('[data-editor-step="parts"] button').click();
  await app.settle();
  const sheet = partsSheet(app);
  await sheet.getByRole('list', { name: app.t('Order') }).getByRole('button', { name: app.t('Remove {name}', { name: 'Chorus' }) }).click();
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await saveSongSection(app);
  await expect.poll(async () => !!(await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.track_arrangement).toBe(true);
  await home(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  // Nothing left to fix: it waits under More.
  const ready = await openReadyRow(app, false);
  await ready.click();
  await app.settle();
  const after = dialog(app, 'Ready to play');
  await expect(after).toContainText(app.t('Close to the length of the sections marked on the track.'));
  await expect(after).not.toContainText(app.t('The track looks much shorter than the lyrics (a cut version?).'));
});

test.describe('as a member', () => {
  test.use({ role: 'member' });

  test('no Song parts on the recording tool on the song page', async ({ app }) => {
    await liveV2(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await expect(app.page.locator('[data-editor-step="parts"]')).toHaveCount(0);
  });
});
