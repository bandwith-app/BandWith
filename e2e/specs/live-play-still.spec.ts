import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';
import { holdStop } from '../support/live';
import { big, openLiveOn, transport } from '../support/liveBand';

/** Words never move at Play, nor at Stop: whichever song of the setlist it is. */
test.use({ role: 'admin', autoOpen: false });

const lyrics = '# Verse\n[C]Lanterns in the [F]rain\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow';

test(`Play and Stop move no words @smoke`, async ({ app }) => {
  test.slow();
  await app.open();
  await app.editDb((db) => {
    for (const s of db.songs) Object.assign(s, { bpm: 120, time_signature: '4/4', chord_chart: null, line_timing: null, backing_track: false, lyrics: '# Verse\n[C]Lanterns in the [F]rain\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow' });
  });
  await openLiveOn(app, SEED.gigToday, { lyrics });
  const { page, t } = app;
  // Where the first line stands on the screen.
  const y = () =>
    page.evaluate(() => {
      const line = [...document.querySelectorAll<HTMLElement>('[data-line]')].find((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0);
      return line ? Math.round(line.getBoundingClientRect().top) : null;
    });
  const moved: string[] = [];
  for (let song = 1; song <= 3; song++) {
    if (song > 1) {
      await transport(page).getByRole('button', { name: t('Next song') }).click();
      await page.waitForTimeout(1_000);
    }
    await expect.poll(y).not.toBeNull();
    const rest = await y();
    await big(page).click();
    for (const at of [300, 900]) {
      await page.waitForTimeout(at);
      const now = await y();
      if (Math.abs(now! - rest!) > 2) moved.push(`song ${song}, counting: ${rest} to ${now}`);
    }
    await holdStop(app);
    await page.waitForTimeout(900);
    const after = await y();
    if (Math.abs(after! - rest!) > 2) moved.push(`song ${song}, stopped: ${rest} to ${after}`);
  }
  expect(moved).toEqual([]);
});
