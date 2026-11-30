import type { Locator } from '@playwright/test';
import { test, expect } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * A line of chords only (an intro, stored by songImport.ts as "♪ [C] [G]"):
 * one compact row of chords on the song page and in Practise full screen,
 * with no stray "♪" under it. "|" is a thin bar line, two spaces a wider
 * gap between bars, "x2" a small note (11-30, after the Mirage cleanup).
 */

const INTRO = ['# Intro', '♪ [C] [G]  [Am] [F]', '♪ [C] | [G] | [F]  x2', ''];

async function expectChordRows(where: Locator, what: string) {
  const rows = where.locator('[data-chord-row]').filter({ visible: true });
  await expect(rows, `${what}: the two intro lines are chord rows`).toHaveCount(2);
  await expect(where, `${what}: no stray ♪`).not.toContainText('♪');
  await expect(rows.first().locator('[data-chord]')).toHaveCount(4);
  await expect(rows.nth(1).locator('[data-bar]')).toHaveCount(2);
  await expect(rows.nth(1)).not.toContainText('|');
  await expect(rows.nth(1).locator('[data-chord-note]')).toHaveText('x2');

  // Compact: one row, lower than a sung line (chords over words), and inside the screen.
  const row = (await rows.first().boundingBox())!;
  const sung = (await where.locator('[data-line]:not([data-chord-row])').filter({ visible: true }).first().boundingBox())!;
  expect(row.height, `${what}: a chord row is one short row`).toBeLessThan(sung.height * 0.75);
  const vp = where.page().viewportSize()!;
  expect(row.x + row.width, `${what}: the row fits the screen`).toBeLessThanOrEqual(vp.width + 1);
}

test('@smoke a line of chords only is one compact row on the song page and in Practise', async ({ app }) => {
  // "Lyrics & chords" (the chord rows hide in the Lyrics view).
  await app.page.evaluate(() => localStorage.setItem('bw-song-view', 'chords'));
  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Paper Boats')!;
    song.lyrics = [...INTRO, String(song.lyrics)].join('\n');
  });
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await expectChordRows(songPage(app), 'song page');
  await app.check('Song page with chord rows');

  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practise')}`) }).click();
  await app.settle();
  const reader = app.page.getByRole('dialog', { name: / · Paper Boats$/ }).filter({ visible: true });
  await expect(reader).toBeVisible();
  // Full screen means on top: the reader, not the song page under it (iPad portrait had them at the same z).
  const onTop = await reader.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  });
  expect(onTop, 'Practise opens over the song page').toBe(true);
  await expectChordRows(reader, 'Practise');
  await app.check('Practise with chord rows');

  // Lyrics only: the chord rows go away, nothing of them is left.
  await reader.getByRole('tab', { name: app.t('Lyrics'), exact: true }).click();
  await expect(reader.locator('[data-chord-row]')).toHaveCount(0);
  await expect(reader).not.toContainText('♪');
  await expect(reader).toContainText('Hold the line');
});
