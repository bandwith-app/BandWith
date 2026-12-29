import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { serveTrack } from '../support/practice';
import { openReadyRow, openRepertoire, openSong, openSongEditor, openTrack, saveSongSection, songEditor } from '../support/songs';

/**
 * Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6): what the device works out by itself.
 * - BPM: a recording just picked for a song with no BPM gives it, before it is saved.
 * - A cut track: the sections it skips are taken out in Track (track.spec.ts has the page), then its length is right.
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

/** A click at 120 for 10 s: what a recording with a clear beat sounds like to the BPM finder. */
const clickTrack = () => wav(10, (t) => tick(t, Math.floor(t * 2) / 2));

async function liveV2(app: App) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
}

/** Back to Home with the app read again (a song page or the form may still be open on a phone). */
const home = (app: App) => app.editDb(() => {});

const dialog = (app: App, name: string) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t(name))) }).filter({ visible: true });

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

test('@smoke a cut track: Ready to play says it, the section it skips is taken out in Track, and then the length is right', async ({ app }) => {
  test.slow();
  await serveTrack(app);
  await liveV2(app);
  // The track is a cut: 12 s, the verse only (the song as written is 2 sections, 32 s).
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { duration_seconds: 12, track_arrangement: null });
  });
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await (await openReadyRow(app)).click();
  await app.settle();
  const before = dialog(app, 'Ready to play');
  await expect(before).toContainText(app.t('The track looks much shorter than the lyrics (a cut version?).'));
  // The fix opens the song's editor on Track.
  await before.getByRole('button', { name: app.t('Check the sections, in Track.') }).click();
  await app.settle();
  await expect(songEditor(app).locator('[data-editor-step="tempo"]')).toBeInViewport();
  const track = await openTrack(app);
  await track.locator('[data-step="sections"]').click();
  const rows = track.locator('[data-section]');
  await rows.last().locator('button').first().click();
  await rows.last().getByRole('button', { name: app.t('Remove {name}', { name: 'Chorus' }), exact: true }).click();
  await expect(rows).toHaveCount(1);
  await track.locator('[data-step="tempo"]').click();
  const which = track.locator('[data-which]');
  if (await which.count()) await which.getByRole('button', { name: app.t('Keep'), exact: true }).click();
  const inTime = track.getByRole('button', { name: app.t('In time'), exact: true });
  if (await inTime.count()) await inTime.click();
  // The sections left don't fill the file served here: then it is “Keep anyway”, else “They match”.
  for (const [step, ...keys] of [['sections', 'They match', 'Keep anyway'], ['lyrics', 'They follow']]) {
    if (!(await track.count())) break;
    await track.locator(`[data-step="${step}"]`).click();
    await app.settle();
    const yes = track.getByRole('button', { name: new RegExp(`^(${keys.map((k) => app.t(k)).join('|')})$`) });
    if (await yes.count()) await yes.click();
  }
  if (await track.count()) await track.getByRole('button', { name: app.t('Back to the song'), exact: true }).click();
  await saveSongSection(app);
  await expect
    .poll(async () => ((await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.track_plan as { sections: { name: string }[] } | null)?.sections.map((x) => x.name))
    .toEqual(['Verse']);
  await home(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await (await openReadyRow(app, false)).click();
  await app.settle();
  const after = dialog(app, 'Ready to play');
  await expect(after).toContainText(app.t('Close to the length of the sections marked on the track.'));
  await expect(after).not.toContainText(app.t('The track looks much shorter than the lyrics (a cut version?).'));
});

test.describe('as a member', () => {
  test.use({ role: 'member' });

  test('no Track box on the song page', async ({ app }) => {
    await liveV2(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await expect(app.page.locator('[data-editor-step="tempo"]')).toHaveCount(0);
  });
});
