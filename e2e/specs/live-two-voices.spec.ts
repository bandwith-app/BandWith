import { lyricsHash } from '../../src/lib/lineTiming';
import { test, expect, type App } from '../fixtures';
import { serveTrack } from '../support/practice';
import { editOpenSong, openRepertoire, openSong, openTrack, saveSongSection } from '../support/songs';

/**
 * Two voices at once (src/lib/lineOverlap.ts). In Track, Lyrics, an admin turns on "Together"
 * between two neighboring lines sung by different voices; the times of the lines stay as they
 * were. Runs on every device profile, the Duo postures included: every switch can be reached.
 */
const LYRICS = '# Verse\n{v2}[C]Ferry lights across the water{/v2}\n[F]Staten Island fading slow\n{v2}[G]Leave the porch light on{/v2}\n[C]Two more stops to go';
const TIMING = { v: 1, hash: lyricsHash(LYRICS), at: [0, 7, 15, 22], mode: 'bars', bars: [1.75, 2, 1.75, 2] };
const ALONE = LYRICS.replace(/\{\/?v2\}/g, '');

const timingOf = async (app: App) => (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing;

async function openLyrics(app: App) {
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await editOpenSong(app);
  const track = await openTrack(app);
  await track.locator('[data-step="lyrics"]').click();
  await app.settle();
  return track;
}
async function withLyrics(app: App, lyrics: string) {
  await serveTrack(app);
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { lyrics, line_timing: { ...TIMING, hash: lyricsHash(lyrics) }, chord_chart: null, arrangement: null });
  });
  return openLyrics(app);
}

test('@smoke Track, Together: two lines of different voices stay lit together', async ({ app }) => {
  // The editor is opened twice, with a reload between: over a minute on a slow runner.
  test.setTimeout(120_000);
  const track = await withLyrics(app, LYRICS);
  const switches = track.getByRole('switch');
  await expect(switches).toHaveCount(3);
  const first = switches.first();
  await first.scrollIntoViewIfNeeded();
  await expect(first).not.toBeChecked();
  await expect(first).toHaveAccessibleName(app.t('Together: “{first}” and “{second}”', { first: 'Ferry lights across the water', second: 'Staten Island fading slow' }));
  await first.click();
  await expect(first).toBeChecked();
  await app.check('Track: Together');
  await track.getByRole('button', { name: app.t('Back to the song'), exact: true }).click();
  await saveSongSection(app);
  await expect.poll(() => timingOf(app)).toMatchObject({ over: [[0, 32]] });
  // Opened again: still on.
  await app.editDb(() => {});
  await expect((await openLyrics(app)).getByRole('switch').first()).toBeChecked();
});

test('Track with one voice: no Together', async ({ app }) => {
  const track = await withLyrics(app, ALONE);
  await expect(track.locator('[data-row]')).toHaveCount(4);
  await expect(track.locator('[data-together]')).toHaveCount(0);
});
