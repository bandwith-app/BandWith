import { test, expect, type App } from '../fixtures';
import { openEvent, SEED } from '../support/flows';

/**
 * Live v2 (plan part D, direction A on phones): with the band flag on (here
 * the device override bw-live-v2), Stage mode opens on the song with one
 * strip on top (song · next · section bar · Options) and the labelled
 * transport at the bottom (Prev · state · Next). Off, nothing changes
 * (every other Stage spec runs with it off).
 */

const DB = 'bw-demo-db-v6';
const CHART = {
  v: 1,
  source: 'ireal',
  title: 'Superstition',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }, { chords: ['F'] }, { chords: ['C'] }] },
  ],
};
const LYRICS = '# Verse\n[C]Walking down to Canal [F]Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on [G]tight\n[F]Hold on, the [C]night';

async function openV2(app: App) {
  const { page } = app;
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate((k) => !!localStorage.getItem(k), DB), { timeout: 30_000 }).toBe(true);
  await page.evaluate(
    ({ k, chart, lyrics }) => {
      const db = JSON.parse(localStorage.getItem(k) || '{}');
      const s = db.songs.find((x: { title: string }) => x.title === 'Superstition');
      Object.assign(s, { bpm: 120, time_signature: '4/4', chord_chart: chart, lyrics, line_timing: null, backing_track: false });
      localStorage.setItem(k, JSON.stringify(db));
      localStorage.setItem('bw-song-view', 'chords');
      localStorage.setItem('bw-live-v2', 'on');
    },
    { k: DB, chart: CHART, lyrics: LYRICS },
  );
  await app.open();
  await openEvent(app, SEED.gigToday);
  await app.button('Open stage mode', { exact: true }).first().click();
  await app.settle();
}

test.describe('Live v2 screen', () => {
  test.use({ autoOpen: false });

  test('@smoke opens on the song: strip on top, labelled transport at the bottom, Options in one sheet', async ({ app }, info) => {
    await openV2(app);
    const { page } = app;
    const strip = page.locator('[data-v2-strip]');
    const transport = page.locator('[data-v2-transport]');
    await expect(strip).toBeVisible();
    await expect(transport).toBeVisible();
    await expect(transport.getByRole('button', { name: app.t('Previous song') })).toBeVisible();
    // The demo user leads tonight's gig: Play, counted in.
    await expect(transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') })).toBeVisible();
    // Every transport control is at least 56 px tall.
    for (const b of await transport.locator('button').all()) {
      const box = await b.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(56);
    }
    // The transport sits under the song, inside the screen.
    const vp = page.viewportSize()!;
    const tBox = (await transport.boundingBox())!;
    expect(tBox.y + tBox.height).toBeLessThanOrEqual(vp.height + 1);
    if (process.env.V2_SHOTS) await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-song.png` });
    await app.check('live v2, song');

    await strip.getByRole('button', { name: app.t('Options') }).click();
    const sheet = page.getByRole('dialog', { name: app.t('Options') });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: app.t('Exit live') })).toBeVisible();
    if (process.env.V2_SHOTS) await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-options.png` });
    await sheet.getByRole('button', { name: app.t('Close') }).click();
    await expect(sheet).toHaveCount(0);

    // Play: the count-in, then the section bar lights the verse.
    await transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') }).click();
    await expect(transport.getByRole('button', { name: app.t('Stop the song for everyone') })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-section-bar] [data-now]')).toHaveCount(1, { timeout: 15_000 });
    if (process.env.V2_SHOTS) await page.screenshot({ path: `${process.env.V2_SHOTS}/${info.project.name}-playing.png` });
    await transport.getByRole('button', { name: app.t('Stop the song for everyone') }).click();
    await expect(transport.getByRole('button', { name: app.t('Play: count in the band, then the song starts') })).toBeVisible();
  });
});
