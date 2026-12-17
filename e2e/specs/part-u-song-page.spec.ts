import { test, expect } from '../fixtures';
import { editSongSection, openRepertoire, openSong, saveSongSection, songPage } from '../support/songs';
import { escapeRe } from '../support/flows';

/**
 * Part U · U2.4 the song page (design a/16 phone, a/17 iPad, a/19 Duo book).
 * Tapping a song opens its page: who it is by and in how many setlists, the
 * chips (key, tempo, length, status), the sections (Lyrics & chords, Audio &
 * files, Get ready for Live, Band notes, Just for you), each with its pencil
 * (song editor, 12-15), and one pinned bar with Practise (lime) and Options. On a phone
 * it fills the screen; on a tablet or the Duo book it opens beside the list.
 */

test('@smoke @duo-book a song opens its page: chips, tabs, Practice and Options', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);

  await expect(page.getByRole('heading', { name: 'Paper Boats' })).toBeVisible();
  await expect(page).toContainText('June Calloway');
  const chips = page.getByRole('list', { name: app.t('Song details') });
  for (const c of ['C', '96 BPM', '3:34']) await expect(chips).toContainText(c);
  await expect(chips).toContainText(app.t('Ready'));

  const tabs = page.getByRole('tab');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: app.t('Band notes'), exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: app.t('Just for you'), exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: app.t('Audio & files'), exact: true })).toBeVisible();
  // Editing is on the page, not hidden under Options.
  await expect(page.getByRole('button', { name: app.t('Edit song info'), exact: true })).toBeVisible();
  // The band's note sits above the lyrics, and has its own tab.
  await expect(page).toContainText('Capo 2 on acoustic.');
  await page.getByRole('tab', { name: app.t('Band notes'), exact: true }).click();
  await expect(page.getByRole('tabpanel')).toContainText('Capo 2 on acoustic.');

  // One pinned bar: Practise is the primary, Options holds the rest.
  const practise = page.getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) });
  await expect(practise).toHaveCount(1);
  await expect(practise).toBeInViewport();
  await page.getByRole('button', { name: app.t('Options'), exact: true }).click();
  const options = app.page.getByRole('dialog').filter({ visible: true }).last();
  await expect(options.getByRole('button', { name: app.t('Edit'), exact: true })).toHaveCount(0);
  await expect(options.getByRole('button', { name: new RegExp(`^${app.t('Back to learning')}`) })).toBeVisible();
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

  // Back closes it: the page's own Back, or on the Duo book the rail's (the page header has none there).
  await app.page
    .getByRole('button', { name: new RegExp(`^(${escapeRe(app.t('Go back'))}|${escapeRe(app.t('Back'))})$`) })
    .filter({ visible: true })
    .last()
    .click();
  await app.settle();
  await expect(songPage(app)).toHaveCount(0);
});

test('@smoke Practice opens the song full screen', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  await songPage(app).getByRole('button', { name: new RegExp(`^${app.t('Practice')}`) }).click();
  await app.settle();
  // The full-screen reader ("Lyrics & chords · Paper Boats"), above the page.
  const reader = app.page.getByRole('dialog', { name: / · Paper Boats$/ }).filter({ visible: true });
  await expect(reader).toBeVisible();
  await expect(reader).toContainText('Hold the');
});

test('@smoke the Chart view moves the key too, like Lyrics & chords', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('group', { name: app.t('Song view') }).getByRole('button', { name: app.t('Chart'), exact: true }).click();
  const transpose = panel.getByRole('group', { name: app.t('Transpose') });
  await expect(transpose).toBeVisible();
  // C → D: the key on the control and the structure's chords move together.
  await transpose.getByRole('button', { name: app.t('Transpose up a semitone') }).click();
  await transpose.getByRole('button', { name: app.t('Transpose up a semitone') }).click();
  await expect(transpose).toContainText('D');
  await expect(transpose).toContainText('+2');
  // Back to the original key for the next test (one setting per song, kept on the device).
  await transpose.getByRole('button', { name: app.t('Back to the original key') }).click();
});

test('@smoke a section saves on its own: Song info, then the page and the list show it', async ({ app }) => {
  await openRepertoire(app);
  const sheet = await editSongSection(app, 'Paper Boats', 'info');
  await sheet.getByRole('textbox', { name: app.t('BPM'), exact: true }).fill('104');
  await sheet.getByLabel(app.t('Key'), { exact: true }).selectOption('Bb');
  await app.check('Song info sheet');
  await saveSongSection(app);
  await expect.poll(async () => (await app.readDb()).songs.find((s) => s.title === 'Paper Boats')).toMatchObject({ bpm: 104, key: 'Bb' });
  const chips = songPage(app).getByRole('list', { name: app.t('Song details') });
  await expect(chips).toContainText('104 BPM');
  // Written as written: Bb, never BB.
  await expect(chips.getByText('Bb', { exact: true })).toBeVisible();
});

test('@smoke Audio & files: what the song has is listed, empty slots are one tap away', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);
  await page.getByRole('tab', { name: app.t('Audio & files'), exact: true }).click();
  await expect(page.getByRole('list', { name: app.t('Audio & files') })).toBeVisible();
  await app.check('Audio & files section');
  const empty = page.locator('[data-empty-slot]').first();
  if (await empty.count()) {
    await empty.click();
    await app.settle();
    await expect(app.page.getByTestId('song-files-sheet').filter({ visible: true })).toBeVisible();
    await app.check('Audio & files sheet');
  }
});
