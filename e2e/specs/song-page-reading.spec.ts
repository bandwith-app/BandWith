import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, PLAY, songPage } from '../support/songs';

/**
 * The song page that opens on the music and plays there (Repertoire 2.0, blocks 1 and 2; flag
 * song_page_v2, forced here as docs/flags.md says for test devices).
 */
const open = async (app: App, title: string) => {
  await app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    // They know how to call the menus: nothing shows by itself.
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
  await openRepertoire(app);
  await openSong(app, title);
};
const menu = (app: App, side: 'top' | 'bottom') => songPage(app).locator(`[data-menu="${side}"]`);
/** The two buttons of the reading page, at the bottom right: the arrow opens the menu, the one under it plays and pauses. */
const wayIn = (app: App) => songPage(app).locator('[data-way-in]');
const readPlay = (app: App) => songPage(app).locator('[data-read-play]');
const play = (app: App) => menu(app, 'bottom').locator(PLAY);

test('the first line of the song is in the first 160 px, the menus come with a tap and move nothing', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'measured at 390 × 844');
  await open(app, 'Last Train to Bay Ridge');
  await expect(menu(app, 'top')).toBeHidden();
  const line = songPage(app).locator('p[data-line]').first();
  const at = (await line.boundingBox())!.y;
  expect(at).toBeLessThan(160);
  // One above the other at the bottom right, 48 px each, 12 apart, 16 from the edge; nothing beside the title any more.
  const way = (await wayIn(app).boundingBox())!;
  const go = (await readPlay(app).boundingBox())!;
  for (const b of [way, go]) {
    expect(b.width).toBeCloseTo(48, 0);
    expect(b.height).toBeCloseTo(48, 0);
    expect(b.x + b.width).toBeCloseTo(390 - 16, 0);
  }
  expect(go.y - (way.y + way.height)).toBeCloseTo(12, 0);
  expect(go.y + go.height).toBeLessThanOrEqual(844 - 16 + 0.5);
  expect(way.y).toBeGreaterThan(844 / 2);
  // The song's last line goes up past them.
  const last = songPage(app).locator('[data-line]').last();
  await songPage(app).locator('[data-song-body]').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await expect.poll(async () => { const b = (await last.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(way.y);
  await songPage(app).locator('[data-song-body]').evaluate((e) => { e.scrollTop = 0; });
  await expect.poll(async () => Math.round((await line.boundingBox())!.y - at)).toBe(0);
  await wayIn(app).click();
  await expect(menu(app, 'top')).toBeVisible();
  await expect(menu(app, 'top').getByRole('button', { name: app.t('Back'), exact: true })).toBeVisible();
  await expect(menu(app, 'top').getByRole('button', { name: app.t('Edit song'), exact: true })).toBeVisible();
  await expect(play(app)).toBeVisible();
  // The menu has its own Play: one at a time.
  await expect(readPlay(app)).toHaveCount(0);
  expect((await line.boundingBox())!.y).toBeCloseTo(at, 0);
  await app.check('song page, menus open');
});

test('the views, Chords and Play never overlap in the menu', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'one narrow phone is enough');
  await open(app, 'Last Train to Bay Ridge');
  await wayIn(app).click();
  await expect(menu(app, 'bottom')).toBeVisible();
  for (const width of [320, 360, 390]) {
    await app.page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() =>
        menu(app, 'bottom').locator('[data-main-row]').evaluate((row) => {
          const box = (s: string) => row.querySelector(s)!.getBoundingClientRect();
          const tabs = box('[role="tablist"]');
          const chords = box('button[aria-pressed]');
          const play = box('[data-play]');
          return tabs.right <= chords.left + 0.5 && chords.right <= play.left + 0.5 && play.right <= row.getBoundingClientRect().right + 0.5 && chords.width >= 44 && play.width >= 44;
        }),
      )
      .toBe(true);
  }
});

test('Play counts in and plays in the page; one tap reaches Pause; Practice never opens', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'one phone is enough');
  await open(app, 'Last Train to Bay Ridge');
  await readPlay(app).click();
  await expect(songPage(app).locator('[data-song-count]').first()).toBeVisible();
  await expect(readPlay(app)).toHaveCount(0);
  const lit = songPage(app).locator('[data-line][data-follow-now]');
  await expect(lit).toHaveCount(1);
  await expect(songPage(app).locator('[data-song-count]')).toHaveCount(0, { timeout: 15_000 });
  await expect(menu(app, 'bottom')).toBeHidden();
  // Paused in one touch, the words alone as they were; the menu says the same.
  await expect(readPlay(app)).toHaveAttribute('data-read-play', 'playing');
  await readPlay(app).click();
  await expect(readPlay(app)).toHaveAttribute('data-read-play', 'paused');
  await expect(menu(app, 'bottom')).toBeHidden();
  await wayIn(app).click();
  await expect(play(app)).toHaveAttribute('data-play', 'paused');
  await expect(lit).toBeInViewport();
  // The reader would lie over the page.
  await expect(songPage(app)).toBeVisible();
  await expect(app.page.getByTestId('reader-header')).toHaveCount(0);
  await app.check('song page, paused');
});

test('a line held: Play from here, and the note as before', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'one phone is enough');
  await open(app, 'Last Train to Bay Ridge');
  await songPage(app).locator('[data-line-hold]').nth(2).click({ delay: 800 });
  const sheet = app.page.getByRole('dialog', { name: app.t('This line') });
  await expect(sheet.getByRole('button', { name: new RegExp(`^${app.t('Note for me')}`) })).toBeVisible();
  await sheet.getByRole('button', { name: new RegExp(`^${app.t('Play from here')}`) }).click();
  await expect(songPage(app).locator('[data-song-count]').first()).toBeVisible();
});

test.describe('a member', () => {
  test.use({ role: 'member' });
  test('finds Suggest a change first in Options', async ({ app }) => {
    await open(app, 'Paper Boats');
    if (await menu(app, 'top').isHidden()) await wayIn(app).click();
    await menu(app, 'top').getByRole('button', { name: app.t('Options'), exact: true }).click();
    const suggest = app.page.getByRole('dialog').filter({ visible: true }).last().getByRole('button', { name: new RegExp(`^${app.t('Suggest a change')}`) });
    await expect(suggest).toBeVisible();
    await suggest.click();
    await expect(app.page.getByRole('dialog').filter({ hasText: app.t('Suggest to the band') }).last()).toBeVisible();
  });
});

test('@laptop the music is on the Display and every control on the Deck', async ({ app, duo }) => {
  test.skip(!duo?.foldBand, 'needs the fold');
  await open(app, 'Last Train to Bay Ridge');
  const body = (await songPage(app).locator('[data-song-body]').boundingBox())!;
  expect(body.y + body.height).toBeLessThanOrEqual(duo!.foldBand!.top + 0.5);
  expect((await menu(app, 'bottom').boundingBox())!.y).toBeGreaterThanOrEqual(duo!.foldBand!.bottom - 0.5);
});
