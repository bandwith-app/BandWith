import { lyricsHash } from '../../src/lib/lineTiming';
import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openLiveSteps, openRepertoire, saveSongSection } from '../support/songs';

/**
 * Two voices at once (src/lib/lineOverlap.ts). In Lyrics timing an admin turns on "Together"
 * between two neighboring lines sung by different voices; the times of the lines stay as they
 * were. Runs on every device profile, the Duo postures included: every switch can be reached.
 */
const LYRICS = '# Verse\n{v2}[C]Ferry lights across the water{/v2}\n[F]Staten Island fading slow\n{v2}[G]Leave the porch light on{/v2}\n[C]Two more stops to go';
const TIMING = { v: 1, hash: lyricsHash(LYRICS), at: [0, 7, 15, 22], mode: 'bars', bars: [1.75, 2, 1.75, 2] };
const ALONE = LYRICS.replace(/\{\/?v2\}/g, '');

const sheetOf = (app: App) => app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Lyrics timing'))) }).filter({ visible: true });
const timingOf = async (app: App) => (await app.readDb()).songs.find((s) => s.title === 'Ferry Lights')!.line_timing;

async function openTiming(app: App, lyrics: string) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Ferry Lights')!, { lyrics, line_timing: { ...TIMING, hash: lyricsHash(lyrics) }, chord_chart: null, arrangement: null });
  });
  await openRepertoire(app);
  await openLiveSteps(app, 'Ferry Lights');
  await app.page.locator('[data-editor-step="timing"] button').filter({ visible: true }).click();
  await app.settle();
  return sheetOf(app);
}

test('@smoke Lyrics timing, Together: two lines of different voices stay lit together', async ({ app }) => {
  // The editor is opened twice, with a reload between: 17 s on a Mac (2.0.2 the same), over a minute on a slow runner.
  test.setTimeout(120_000);
  const { page } = app;
  const sheet = await openTiming(app, LYRICS);
  const switches = sheet.getByRole('switch');
  await expect(switches).toHaveCount(3);
  const first = switches.first();
  await first.scrollIntoViewIfNeeded();
  await expect(first).not.toBeChecked();
  await expect(first).toHaveAccessibleName(app.t('Together: “{first}” and “{second}”', { first: 'Ferry lights across the water', second: 'Staten Island fading slow' }));
  const target = (await sheet.locator('[data-together] label').first().boundingBox())!;
  expect(target.height).toBeGreaterThanOrEqual(44);
  await first.click();
  await expect(first).toBeChecked();
  await app.check('Lyrics timing: Together');
  // The last pair can be reached too, and changed back.
  await switches.last().scrollIntoViewIfNeeded();
  await switches.last().click();
  await switches.last().click();
  await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
  await saveSongSection(app);
  // Saved with the recording it was timed to (`audio`), the times as they were.
  await expect.poll(() => timingOf(app)).toMatchObject({ ...TIMING, over: [[0, 32]] });
  // Opened again: still on.
  await app.editDb(() => {});
  await openRepertoire(app);
  await openLiveSteps(app, 'Ferry Lights');
  await page.locator('[data-editor-step="timing"] button').filter({ visible: true }).click();
  await app.settle();
  await expect(sheetOf(app).getByRole('switch').first()).toBeChecked();
});

test('Lyrics timing with one voice: no Together', async ({ app }) => {
  const sheet = await openTiming(app, ALONE);
  await expect(sheet.getByRole('button', { name: app.t('More bars'), exact: true })).toHaveCount(4);
  await expect(sheet.getByRole('switch')).toHaveCount(0);
  await expect(sheet.locator('[data-together]')).toHaveCount(0);
});
