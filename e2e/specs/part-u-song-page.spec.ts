import { test, expect } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';
import { escapeRe } from '../support/flows';

/**
 * Part U · U2.4 the song page (design a/16 phone, a/17 iPad, a/19 Duo book).
 * Tapping a song opens its page: who it is by and in how many setlists, the
 * chips (key, tempo, length, status), the tabs (Lyrics & chords, Band notes,
 * My notes…) and one pinned bar with Practise (lime) and Options. On a phone
 * it fills the screen; on a tablet or the Duo book it opens beside the list.
 */

test('@smoke @duo-book a song opens its page: chips, tabs, Practice and Options', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);

  await expect(page.getByRole('heading', { name: 'Paper Boats' })).toBeVisible();
  await expect(page).toContainText('The Demo Band');
  const chips = page.getByRole('list', { name: app.t('Song details') });
  for (const c of ['C', '96 BPM', '3:34']) await expect(chips).toContainText(c);
  await expect(chips).toContainText(app.t('Ready'));

  const tabs = page.getByRole('tab');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: app.t('Band notes'), exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: app.t('My notes'), exact: true })).toBeVisible();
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
  await expect(options.getByRole('button', { name: app.t('Edit'), exact: true })).toBeVisible();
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

test('@smoke the Chart tab moves the key too, like Lyrics & chords', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const page = songPage(app);
  await page.getByRole('tab', { name: app.t('Chart'), exact: true }).click();
  const panel = page.getByRole('tabpanel');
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
