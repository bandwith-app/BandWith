import { test, expect } from '../fixtures';
import { SEED } from '../support/flows';
import { largeText } from '../support/largeText';
import { big, openLiveOn, transport } from '../support/liveBand';

/** "End of the setlist" comes over the song: no word moves for it, and the lit line stays whole. */
test.use({ role: 'admin', autoOpen: false });

const lyrics = '# Verse\n[C]Lanterns in the [F]rain\n[C]Over the [F]station\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow';
const chart = { v: 1, source: 'ireal', title: 'Paper Boats', time: '4/4', sections: [{ label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }] }, { label: 'Chorus', bars: [{ chords: ['G'] }, { chords: ['G'] }] }] };

test(`the end of the setlist moves no words @smoke`, async ({ app }) => {
  test.slow();
  await app.open();
  await app.editDb((db) => {
    for (const s of db.songs) Object.assign(s, { bpm: 240, time_signature: '4/4', chord_chart: chart, duration: 8, line_timing: null, backing_track: false, lyrics: '# Verse\n[C]Lanterns in the [F]rain\n[C]Over the [F]station\n# Chorus\n[G]Paper boats go by\n[G]Down the river slow' });
  });
  await openLiveOn(app, SEED.gigToday, { chart, lyrics, bpm: 240 });
  const { page, t } = app;
  const next = transport(page).getByRole('button', { name: t('Next song') });
  for (let i = 0; i < 15 && (await next.isEnabled()); i++) {
    await next.click();
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(500);
  await big(page).click();
  // Where the last words stand on the screen, and where the lit line is.
  const read = () =>
    page.evaluate(() => {
      const lines = [...document.querySelectorAll<HTMLElement>('[data-line]')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0);
      const card = document.querySelector('[data-v2-set-end]')?.getBoundingClientRect();
      const lit = lines.find((e) => e.hasAttribute('data-follow-now'))?.getBoundingClientRect();
      const covered = card && lit ? Math.round(Math.min(card.bottom, lit.bottom) - Math.max(card.top, lit.top)) : 0;
      return { y: Math.round(lines.at(-1)!.getBoundingClientRect().top), card: !!card, covered, lit: lit ? [Math.round(lit.top), Math.round(lit.bottom)] : null };
    });
  let before = await read();
  for (let i = 0; i < 100; i++) {
    await page.waitForTimeout(250);
    const now = await read();
    if (now.card) break;
    before = now;
  }
  await page.waitForTimeout(800);
  const after = await read();
  expect(after.card).toBe(true);
  console.log(test.info().project.name, JSON.stringify({ before, after }));
  expect(Math.abs(after.y - before.y), JSON.stringify({ before, after })).toBeLessThanOrEqual(2);
  expect(after.covered).toBeLessThanOrEqual(0);
});
