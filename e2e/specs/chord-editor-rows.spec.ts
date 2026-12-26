import { test, expect } from '../fixtures';
import { openRepertoire, openSongEditor, saveSongSection } from '../support/songs';

/**
 * A line of chords only (#391 follow-up): each chord is its own target, the
 * bar lines and "x2" are drawn but are not words, and changing one chord keeps
 * the rest of the line. 2.0: the words and the chords are written on one page,
 * so the line is there as it is stored and its chords are tapped right on it.
 */
test('@smoke the chord editor edits a line of chords only chord by chord', async ({ app }) => {
  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Paper Boats')!;
    song.lyrics = ['# Intro', '♪ [C] [G]  [Am] | [F]  x2', '', String(song.lyrics)].join('\n');
  });
  await openRepertoire(app);
  const editor = await openSongEditor(app, 'Paper Boats', 'Chords');
  const box = editor.getByRole('textbox', { name: app.t('Lyrics'), exact: true });
  await expect(box).toHaveValue(/\n♪ \[C\] \[G\] {2}\[Am\] \| \[F\] {2}x2\n/);
  const row = editor.locator('[data-row-chord]');
  const names = (chords: string[]) => chords.map((chord) => app.t('Chord {chord}', { chord }));
  const labels = () => row.evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')));
  // Four targets: the bar line, "x2" and the sign of the line are none.
  await expect.poll(labels).toEqual(names(['C', 'G', 'Am', 'F']));
  // Inside the screen, every chord a full tap target, none over another.
  const vp = app.page.viewportSize()!;
  let right = 0;
  for (const b of await row.all()) {
    const at = (await b.boundingBox())!;
    expect(at.height).toBeGreaterThanOrEqual(44);
    expect(at.x).toBeGreaterThanOrEqual(right - 1);
    right = at.x + at.width;
  }
  expect(right).toBeLessThanOrEqual(vp.width + 1);
  await app.check('Editor with a line of chords');

  await row.nth(2).click();
  await expect(row.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await editor.getByRole('group', { name: app.t('Chords of the song') }).getByRole('button', { name: 'G', exact: true }).click();
  await expect.poll(labels).toEqual(names(['C', 'G', 'G', 'F']));
  await expect(box).toHaveValue(/\n♪ \[C\] \[G\] {2}\[G\] \| \[F\] {2}x2\n/);
  // Saved with the one chord changed, and nothing else of the line.
  await saveSongSection(app);
  await expect.poll(async () => String((await app.readDb()).songs.find((s) => s.title === 'Paper Boats')!.lyrics)).toContain('# Intro\n♪ [C] [G]  [G] | [F]  x2\n');
});
