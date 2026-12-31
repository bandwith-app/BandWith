import { test, expect } from '../fixtures';
import { largeText } from '../support/largeText';
import { SEED } from '../support/flows';
import { big, openLiveOn } from '../support/liveBand';

/** A set-up track says its part beside the key: a longer one takes a second line, and the words under it must not move. */
test.use({ role: 'admin', autoOpen: false });

const PARTS = [['Verse 1', 2], ['Pre-Chorus', 3], ['Instrumental', 2], ['Solo', 2]] as const;

test('the part beside the key moves nothing, larger text @smoke', async ({ app }) => {
  await app.open();
  await app.editDb((db) => {
    for (const s of db.songs) Object.assign(s, { key: 'C#m', track_plan: { v: 1, file: '', key: '', bpm: 120, bar1: 0, segments: [], ok: { grid: false, sections: true, lyrics: true }, sections: [['Verse 1', 2], ['Pre-Chorus', 3], ['Instrumental', 2], ['Solo', 2]].map(([name, bars]) => ({ name, bars, lines: [] })) } });
  });
  await openLiveOn(app, SEED.gigToday, { view: 'chords', sections: PARTS.map(([label, bars]) => ({ label, bars })) });
  const { page } = app;
  await largeText(app, 1.6);
  const facts = page.locator('[data-v2-facts]').filter({ visible: true }).first();
  // Its height is what would push the words: the same from before Play to the last bar.
  const tall = () => facts.evaluate((e) => Math.round(e.getBoundingClientRect().height));
  await expect(facts).toBeVisible();
  const before = await tall();
  await big(page).click();
  const seen = new Set<number>();
  await expect
    .poll(
      async () => {
        seen.add(await tall());
        return facts.innerText();
      },
      { timeout: 40_000, intervals: [300] },
    )
    .toContain('End in');
  expect([...seen], 'the key line changed height while the song played').toEqual([before]);
});
