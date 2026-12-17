import { test, expect } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * A line of chords only in the chord editor (#391 follow-up): each chord is
 * its own target, the bar lines and "x2" are drawn but are not words, and
 * changing one chord keeps the rest of the row.
 */
test('@smoke the chord editor edits a line of chords only chord by chord', async ({ app }) => {
  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Paper Boats')!;
    song.lyrics = ['# Intro', '♪ [C] [G]  [Am] | [F]  x2', '', String(song.lyrics)].join('\n');
  });
  await openRepertoire(app);
  // Song editor (12-15): Place chords sits on the Lyrics & chords section (it was Options › Edit chords).
  await openSong(app, 'Paper Boats');
  await songPage(app).getByRole('button', { name: app.t('Place chords'), exact: true }).click();
  await app.settle();
  const row = app.page.getByRole('group', { name: app.t('Line of chords') }).filter({ visible: true });
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-chord]')).toHaveText(['C', 'G', 'Am', 'F']);
  await expect(row.locator('[data-bar]')).toHaveCount(1);
  await expect(row).toContainText('x2');
  await expect(row).not.toContainText('♪');
  // Inside the screen, every chord a full tap target.
  const vp = app.page.viewportSize()!;
  const box = (await row.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  for (const b of await row.locator('[data-chord]').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await app.check('Chord editor with a line of chords');

  await row.getByRole('button', { name: 'Am', exact: true }).click();
  await app.page.getByRole('group', { name: app.t('Chords of the song') }).filter({ visible: true }).getByRole('button', { name: 'G', exact: true }).click();
  await expect(row.locator('[data-chord]')).toHaveText(['C', 'G', 'G', 'F']);
  await expect(row.locator('[data-bar]')).toHaveCount(1);
  await expect(row).toContainText('x2');
});
