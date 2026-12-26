import { test, expect, type App } from '../fixtures';
import { pressPlay, stubPlayer } from '../support/practice';
import { backToList, openRepertoire, openSong, openSongMenus, songPage, wholeWindow } from '../support/songs';

/**
 * The checks of the delivered Repertoire prototype that need a real browser, redone on the app:
 * the menus that come and go, playing with them away, the size, reduced motion, a setlist's key, the video.
 */
const on = (app: App) =>
  app.page.evaluate(() => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
  });
const open = async (app: App, title: string) => {
  await on(app);
  await openRepertoire(app);
  await openSong(app, title);
};
const menu = (app: App, side: 'top' | 'bottom') => songPage(app).locator(`[data-menu="${side}"]`);
const wayIn = (app: App) => songPage(app).locator('[data-way-in]');
const body = (app: App) => songPage(app).locator('[data-song-body]');
/** The menus lie over the music (one column); else (two columns, Laptop pose) they are simply there. */
const over = async (app: App) => (await wayIn(app).count()) > 0;
const fitsAcross = async (app: App) => expect(await body(app).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
/** A tap on the page itself, at its left margin: no word, no control. */
const tapPage = async (app: App) => {
  const box = (await body(app).boundingBox())!;
  await app.page.mouse.click(box.x + 6, box.y + box.height / 2);
};
/** Scrolled as a finger does it, a little at every frame: one jump alone is not a reader's scrolling. */
const scrollBy = (app: App, dy: number) =>
  body(app).evaluate(async (e, by) => {
    for (let i = 0; i < 10; i++) {
      e.scrollTop += by / 10;
      await new Promise(requestAnimationFrame);
    }
  }, dy);

test('@smoke @desktop the menus come and go with a tap and leave with a scroll, or are simply there', async ({ app, profileId }) => {
  // Short enough that the song has somewhere to scroll.
  if (profileId === 'phone-portrait') await app.page.setViewportSize({ width: 390, height: 520 });
  await open(app, 'Last Train to Bay Ridge');
  if (!(await over(app))) {
    await expect(menu(app, 'top')).toBeVisible();
    await expect(menu(app, 'bottom')).toBeVisible();
    await tapPage(app);
    if (await wholeWindow(app)) {
      // A tablet on its side, a computer: the tap gives the song the whole window (3.35), and its list is one tap away.
      await expect(menu(app, 'top')).toBeHidden();
      await fitsAcross(app);
      await app.check('song page, the whole window');
      await backToList(app);
    }
    await expect(menu(app, 'top')).toBeVisible();
    await fitsAcross(app);
    await app.check('song page, menus always there');
    return;
  }
  await expect(menu(app, 'top')).toBeHidden();
  await expect(menu(app, 'bottom')).toBeHidden();
  await fitsAcross(app);
  await wayIn(app).click();
  await expect(menu(app, 'bottom')).toBeVisible();
  await tapPage(app);
  await expect(menu(app, 'bottom')).toBeHidden();
  await tapPage(app);
  await expect(menu(app, 'top')).toBeVisible();
  const room = await body(app).evaluate((e) => e.scrollHeight - e.clientHeight);
  if (profileId === 'phone-portrait') expect(room).toBeGreaterThan(80);
  if (room > 80) {
    await scrollBy(app, 60);
    await expect(menu(app, 'top')).toBeHidden();
    await scrollBy(app, -60);
    await expect(menu(app, 'top')).toBeHidden();
  }
  await app.check('song page, menus away');
});

test('@smoke playing: the menus go by themselves, stay while paused, and are back on Stop', async ({ app }) => {
  await open(app, 'Paper Boats');
  test.skip(!(await over(app)), 'the menus are always there here');
  const play = menu(app, 'bottom').locator('[data-main-row] [data-play]');
  const count = songPage(app).locator('[data-song-count]').filter({ visible: true });
  await wayIn(app).click();
  await play.click();
  // The count is a card in the lower half, the song above it.
  await expect(count).toHaveCount(1);
  const card = (await count.boundingBox())!;
  expect(card.y + card.height / 2).toBeGreaterThan(app.page.viewportSize()!.height / 2);
  await expect(count).toHaveCount(0);
  await expect(menu(app, 'bottom')).toBeHidden();
  await wayIn(app).click();
  await expect(menu(app, 'bottom')).toBeVisible();
  // Four seconds after the last touch, by design.
  await expect(menu(app, 'bottom')).toBeHidden();
  await wayIn(app).click();
  await play.click();
  await expect(play).toHaveAttribute('data-play', 'paused');
  await app.page.waitForTimeout(5_000);
  await expect(menu(app, 'bottom')).toBeVisible();
  await songPage(app).locator('[data-song-transport]').getByRole('button', { name: app.t('Stop'), exact: true }).click();
  await expect(songPage(app).locator('[data-song-transport]')).toHaveCount(0);
  await expect(menu(app, 'bottom')).toBeVisible();
});

test('@smoke @desktop a chart fits the screen until a size is chosen by hand, and can fit again', async ({ app }) => {
  await open(app, 'Harbor Lights');
  await openSongMenus(app);
  await menu(app, 'bottom').getByRole('tab', { name: app.t('Chart', { context: 'song' }), exact: true }).click();
  await expect(songPage(app).locator('[data-chart-size]')).toBeVisible();
  await openSongMenus(app);
  await menu(app, 'top').getByRole('button', { name: app.t('My setup'), exact: true }).click();
  const setup = app.page.getByRole('dialog', { name: app.t('My setup') });
  const fit = setup.getByRole('switch', { name: app.t('Fit the screen') });
  await expect(fit).toBeChecked();
  await setup.getByRole('button', { name: app.t('Smaller text') }).click();
  await expect(fit).not.toBeChecked();
  await fit.click();
  await expect(fit).toBeChecked();
  await fitsAcross(app);
});

test('@smoke with less motion asked for, a menu that is away has not slid anywhere', async ({ app }) => {
  await app.page.emulateMedia({ reducedMotion: 'reduce' });
  await open(app, 'Last Train to Bay Ridge');
  test.skip(!(await over(app)), 'the menus are always there here');
  await expect(menu(app, 'bottom')).toBeHidden();
  expect(await menu(app, 'bottom').evaluate((e) => getComputedStyle(e).transform)).toBe('none');
});

test('@smoke @desktop a key moved in a setlist shows there, not in the Repertoire, and goes back', async ({ app }) => {
  await on(app);
  await openRepertoire(app);
  const { page } = app;
  const place = (name: string) =>
    page
      .getByRole('tab', { name: new RegExp(`^${app.t(name)}`) })
      .or(page.getByRole('button', { name: new RegExp(`^${app.t(name)}`) }))
      .filter({ visible: true })
      .first();
  const openSet = async () => {
    await place('Setlists').click();
    await app.settle();
    await page.getByRole('button').filter({ hasText: 'Rooftop set', visible: true }).first().click();
    await app.settle();
  };
  await openSet();
  const key = page.locator('[data-set-key]').first();
  const row = await key.getAttribute('data-set-key');
  const title = ((await key.getAttribute('aria-label')) ?? '').split(', ').pop()!;
  const inSet = page.locator(`[data-set-key="${row}"]`);
  const sheet = page.getByRole('dialog', { name: app.t('Key in this setlist') });

  await inSet.click();
  await sheet.getByRole('button', { name: app.t('Transpose down a semitone') }).click();
  // Escape shuts the sheet only: the setlist is still there.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: app.t('Play setlist'), exact: true })).toBeVisible();
  await expect(inSet.locator('[data-moved="-1"]')).toBeVisible();
  const box = (await inSet.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);

  // Its row, where its key is: on the Duo half folded the first song's name is also said large, only to be read.
  await page.locator(`xpath=//*[@data-set-key="${row}"]/ancestor::*[.//*[normalize-space(text())="${title}"]][1]`).getByText(title, { exact: true }).first().click();
  await expect(songPage(app).locator('[data-moved="-1"]').first()).toBeAttached();
  // From a setlist too the song opens bare.
  if (await over(app)) await expect(menu(app, 'top')).toBeHidden();

  // The same song from the Repertoire: its own key.
  await page.reload();
  await app.settle();
  await openRepertoire(app);
  await place('Songs').click();
  await app.settle();
  await openSong(app, title);
  await expect(songPage(app).getByRole('heading', { level: 1 }).first()).toContainText(title);
  await expect(songPage(app).locator('[data-moved]')).toHaveCount(0);

  await page.reload();
  await app.settle();
  await openRepertoire(app);
  await openSet();
  await inSet.click();
  // By what it says on it: the key between the arrows goes back too, and is called the same way.
  await sheet.getByRole('button').filter({ hasText: new RegExp(`^${app.t('Back to {key}', { key: '' }).trim()}`) }).click();
  await sheet.getByRole('button', { name: app.t('Done') }).click();
  await expect(inSet.locator('[data-moved]')).toHaveCount(0);
});

test('@smoke the menus never cover the video', async ({ app }) => {
  await stubPlayer(app, 'https://www.youtube-nocookie.com/embed/**', 'YouTube');
  await app.editDb((db) => {
    Object.assign(db.songs.find((s) => s.title === 'Last Train to Bay Ridge')!, { audio_url: null, spotify_id: null, youtube_url: 'https://youtu.be/Hx7kP2bQm9A' });
  });
  await open(app, 'Last Train to Bay Ridge');
  await pressPlay(app);
  const video = songPage(app).locator('[data-song-outside="youtube"]');
  await expect(video).toBeVisible();
  await openSongMenus(app);
  // Once the menu has slid in: its buttons end where the video starts (a pixel of rounding). Where the menus are
  // always there (two columns, Laptop pose) the video is the top menu's own second row.
  await expect
    .poll(async () => {
      const top = (await menu(app, 'top').locator('header').boundingBox())!;
      const clip = (await video.boundingBox())!;
      return Math.round(top.y + top.height - clip.y);
    })
    .toBeLessThanOrEqual(1);
});
