import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * The song page that opens on the music (Repertoire 2.0, block 1; flag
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
const title = (app: App) => songPage(app).locator('[data-song-title]');

test('the first line of the song is in the first 160 px, the menus come with a tap and move nothing', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'measured at 390 × 844');
  await open(app, 'Last Train to Bay Ridge');
  await expect(menu(app, 'top')).toBeHidden();
  const line = songPage(app).locator('p[data-line]').first();
  const at = (await line.boundingBox())!.y;
  expect(at).toBeLessThan(160);
  await expect(songPage(app).locator('[data-play-dock]')).toBeVisible();
  await title(app).click();
  await expect(menu(app, 'top')).toBeVisible();
  await expect(menu(app, 'top').getByRole('button', { name: app.t('Back'), exact: true })).toBeVisible();
  expect((await line.boundingBox())!.y).toBeCloseTo(at, 0);
  await app.check('song page, menus open');
});

test('the views, Am and Play never overlap in the menu', async ({ app, profileId }) => {
  test.skip(profileId !== 'phone-portrait', 'one narrow phone is enough');
  await open(app, 'Last Train to Bay Ridge');
  await title(app).click();
  await expect(menu(app, 'bottom')).toBeVisible();
  for (const width of [320, 360, 390]) {
    await app.page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() =>
        menu(app, 'bottom').locator('[data-main-row]').evaluate((row) => {
          const box = (s: string) => row.querySelector(s)!.getBoundingClientRect();
          const tabs = box('[role="tablist"]');
          const am = box('button[aria-pressed]');
          const play = box('[data-play]');
          return tabs.right <= am.left + 0.5 && am.right <= play.left + 0.5 && play.right <= row.getBoundingClientRect().right + 0.5 && am.width >= 44 && play.width >= 44;
        }),
      )
      .toBe(true);
  }
});

test.describe('a member', () => {
  test.use({ role: 'member' });
  test('finds Suggest a change first in Options', async ({ app }) => {
    await open(app, 'Paper Boats');
    if (await menu(app, 'top').isHidden()) await title(app).click();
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
