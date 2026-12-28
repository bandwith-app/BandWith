import { test, expect } from '../fixtures';
import { inMenus, leaveSong } from '../support/practice';
import { openRepertoire, openSong, openSongEditor, openSongMenus, openSongOptions, pagePlay, saveSongSection, songEditor, songPage } from '../support/songs';

/**
 * Part U · U2.4 the song page, as Repertoire 2.0 draws it: tapping a song opens its page on the music,
 * with the title and the band's note over it. What surrounded it is one tap away: the views, the quick
 * settings and Play at the bottom, Edit song (admins), My setup and Options at the top. On a phone it
 * fills the screen; on a tablet or the Duo book it opens beside the list.
 *
 * "Practice opens the song full screen" is gone with the reader: the page is where the song is played
 * (song-page-reading: "Play counts in and plays in the page; Practice never opens").
 */

test('@smoke @duo-book a song opens its page: the words, one Play, My setup and Options', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paper Boats');
  // The band's note sits above the song, whole; the song is under it.
  await expect(page.getByRole('note', { name: app.t('Band note') })).toContainText('Capo 2 on acoustic.');
  await expect(page.locator('[data-song-body]')).toContainText('Hold the');

  await openSongMenus(app);
  const views = page.getByRole('tablist', { name: app.t('Song view') });
  await expect(views.locator('[role="tab"][aria-selected="true"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: app.t('Edit song'), exact: true })).toBeVisible();
  // One Play, the primary; nothing else on the page is in its color.
  const play = pagePlay(app);
  await expect(play).toHaveCount(1);
  await expect(play).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-variant="primary"]')).toHaveCount(1);
  // Only for me: My setup, where my notes are too.
  await page.getByRole('button', { name: app.t('My setup'), exact: true }).click();
  await expect(app.page.getByRole('dialog', { name: app.t('My setup') })).toContainText(app.t('Only for you'));
  await app.page.keyboard.press('Escape');
  await app.settle();

  // Options says who it is by, key, tempo, length and status, and holds the rest.
  const options = await openSongOptions(app);
  await expect(options).toContainText(/June Calloway/i);
  const chips = options.getByRole('list', { name: app.t('Song details') });
  for (const c of ['C', '96 BPM', '3:34']) await expect(chips).toContainText(c);
  await expect(options.locator('[data-status-chip]')).toContainText(app.t('Ready'));
  await app.page.keyboard.press('Escape');
  await app.settle();

  // Phone: full screen. iPad landscape / Duo book: beside the list; iPad portrait:
  // a sheet from the right over the dimmed list (a/17). Either way the row is marked.
  const { width: W, height: H } = app.page.viewportSize()!;
  const box = (await page.boundingBox())!;
  const wide = await app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-wide'));
  const book = (await app.page.locator('[data-bw-hub-shell="book"]').count()) > 0;
  if (wide || book) {
    expect(box.x).toBeGreaterThan(W / (wide && H > W ? 4 : 3));
    if (wide) expect(Math.round(box.x + box.width)).toBe(W);
    await expect(app.page.getByTestId('rep-song-row').filter({ hasText: 'Paper Boats', visible: true }).first()).toHaveAttribute('aria-current', 'true');
  } else {
    expect(box.x).toBeLessThan(2);
    expect(Math.round(box.width)).toBe(W);
  }

  // Back closes it: the page's own Back, or on the Duo book the rail's (the page has none there).
  await leaveSong(app);
});

test('@smoke the Chart view moves the key too, like the words', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);
  await inMenus(app, (p) => p.getByRole('tab', { name: app.t('Chart'), exact: true }).click({ timeout: 3_000 }));
  // My key is one tap away, in the row over the views; where that row doesn't fit (a small phone on its side), in My setup.
  const transpose = app.page.getByRole('group', { name: app.t('Transpose') }).filter({ visible: true });
  await inMenus(app, async (p) => {
    if (await transpose.isVisible()) return;
    const quick = p.locator('[data-q="key"]');
    if (await quick.isVisible()) await quick.click({ timeout: 3_000 });
    else await p.getByRole('button', { name: app.t('My setup'), exact: true }).click({ timeout: 3_000 });
    await expect(transpose).toBeVisible({ timeout: 3_000 });
  });
  // C → D: the key on the control and the structure's chords move together.
  const chart = page.locator('[data-song-body]');
  const before = await chart.innerText();
  await transpose.getByRole('button', { name: app.t('Transpose up a semitone') }).click();
  await transpose.getByRole('button', { name: app.t('Transpose up a semitone') }).click();
  await expect(transpose).toContainText('D');
  await expect(transpose).toContainText('+2');
  await expect.poll(() => chart.innerText()).not.toBe(before);
  // Back to the original key for the next test (one setting per song, kept on the device).
  await transpose.getByRole('button', { name: app.t('Back to the original key') }).click();
  await expect.poll(() => chart.innerText()).toBe(before);
});

test('@smoke the editor saves tempo and key in one Save; the page and the list show it', async ({ app }) => {
  await openRepertoire(app);
  const editor = await openSongEditor(app, 'Paper Boats');
  await editor.getByRole('textbox', { name: app.t('BPM'), exact: true }).fill('104');
  await editor.getByLabel(app.t('Key'), { exact: true }).selectOption('Bb');
  await app.check('Song editor, Details');
  // Walk 2-D2: the song has chords, so words and chart are asked about first; nothing is saved until answered.
  await saveSongSection(app);
  await expect(songEditor(app).locator('[data-key-question]')).toBeVisible();
  expect((await app.readDb()).songs.find((s) => s.title === 'Paper Boats')).toMatchObject({ bpm: 96, key: 'C' });
  await songEditor(app).getByRole('button', { name: app.t('Move the chords'), exact: true }).click();
  await expect(songEditor(app).locator('[data-key-question]')).toHaveCount(0);
  await saveSongSection(app);
  await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Paper Boats')).toMatchObject({ bpm: 104, key: 'Bb' });
  await expect(songEditor(app)).toHaveCount(0);
  const chips = (await openSongOptions(app)).getByRole('list', { name: app.t('Song details') });
  await expect(chips).toContainText('104 BPM');
  // As musicians write it: B♭, never BB.
  await expect(chips).toContainText('B♭');
});

test('@smoke Files: what the song has is one tap from Options; Add a file opens the editor on its files', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await (await openSongOptions(app)).getByRole('button', { name: new RegExp(`^${app.t('Files')}`) }).click();
  await app.settle();
  const files = app.page.getByRole('dialog', { name: app.t('Files') }).filter({ visible: true });
  await expect(files).toBeVisible();
  await app.check('Files of the song');
  await files.getByRole('button', { name: app.t('Add a file'), exact: true }).click();
  await app.settle();
  // Paper Boats has no file yet: what can be added is there.
  await expect(songEditor(app).getByRole('button', { name: app.t('Recording'), exact: true })).toBeInViewport({ ratio: 1 });
  // The row that adds the file: on a wide screen "Score link" is there too, a page on another site.
  await expect(songEditor(app).getByRole('button', { name: `${app.t('Score', { context: 'song' })} ${app.t('PDF or photos · max 20 MB each')}`, exact: true })).toBeInViewport({ ratio: 1 });
  await app.check('Editor on the files');
});
