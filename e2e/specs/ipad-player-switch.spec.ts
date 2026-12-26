import { test, expect, type App } from '../fixtures';
import { backToList, openRepertoire, openSong, openSongMenus, pagePlay, playOnPage, songPage, transport, wholeWindow } from '../support/songs';
import { isWide } from '../support/flows';
import { inMenus, serveTrack } from '../support/practice';

/**
 * Owner 12-18 (store build, iPad landscape, Repertoire's three columns):
 * Practice opens the reader (Lyrics · Lyrics & chords · Chord chart) in the
 * detail pane with the recording playing. The mini player, which spans the
 * list and the detail, was cut where the reader began (reader z 102, player
 * z 96); and tapping another song in the list changed the song page under
 * the reader, which stayed on top with the old song, so the tap seemed to do
 * nothing. Tablets and the Duo's two pages (book): on a phone, or a Duo on
 * one page, the reader is full screen over the list (its own Play button).
 */

const mini = (app: App) => app.page.getByRole('region', { name: app.t('Now playing') });
const row = (app: App, title: string) => app.page.getByTestId('rep-song-row').filter({ hasText: title, visible: true }).first();

async function playFerryLights(app: App) {
  // The demo track as a hum the browsers can play: Stop is off while the recording can't load.
  await serveTrack(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await playOnPage(app);
  await app.settle();
}

/** Points across the page's player that something else answers. */
const covered = (app: App) =>
  transport(app).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const out: string[] = [];
    for (const x of [b.left + 8, b.left + b.width / 4, b.left + b.width / 2, b.right - b.width / 4, b.right - 8])
      for (const y of [b.top + b.height / 2, b.top + 6, b.bottom - 6]) {
        const hit = document.elementFromPoint(x, y) as HTMLElement | null;
        if (!el.contains(hit)) out.push(`${Math.round(x)},${Math.round(y)} → ${hit?.closest('[class]')?.className.toString().slice(0, 50) ?? 'nothing'}`);
      }
    return out;
  });

async function playerOfThePage(app: App) {
  await playFerryLights(app);
  await openSongMenus(app);
  expect(await covered(app)).toEqual([]);
  const box = (await transport(app).boundingBox())!;
  // Beside the list (the Duo's two pages) the menus stay: the words end above them, nothing of the song is under
  // the player. With the whole window they come with a tap and lie over the words, as on a phone.
  if (!(await wholeWindow(app))) {
    const words = (await songPage(app).locator('[data-song-body]').boundingBox())!;
    const menu = (await songPage(app).locator('[data-menu="bottom"]').boundingBox())!;
    expect(words.y + words.height).toBeLessThanOrEqual(menu.y + 1);
  }
  const vp = app.page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
  // One player on screen: the mini player stays out of the way of the page that has its own.
  await expect(mini(app)).toHaveCount(0);
  // Stop goes back to the start and the page stays (case 47). The X of the old player closed it: here there is nothing to close.
  await inMenus(app, () => transport(app).getByRole('button', { name: app.t('Stop'), exact: true }).click({ timeout: 3_000 }));
  await expect(pagePlay(app)).toHaveAttribute('data-play', 'stopped');
  await expect(transport(app)).toHaveCount(0);
  // The list it had taken the place of comes back.
  await backToList(app);
  await expect(row(app, 'Paper Boats')).toBeVisible();
}

async function tapAnotherSong(app: App) {
  await playFerryLights(app);
  // 3.35: playing, the song had the whole window. "Back to the list" stops it there, and the next song is one tap.
  const whole = await wholeWindow(app);
  await backToList(app);
  await row(app, 'Paper Boats').click();
  await expect(songPage(app)).toHaveCount(1);
  await expect(songPage(app)).toHaveAttribute('aria-label', 'Paper Boats');
  await expect(row(app, 'Paper Boats')).toHaveAttribute('aria-current', 'true');
  // The recording keeps playing, now in the mini player (the page that had it is closed).
  // Not after the whole window: the way back to the list has stopped it.
  if (whole) await expect(mini(app)).toHaveCount(0);
  else await expect(mini(app)).toContainText('Ferry Lights');
  // And again.
  await row(app, 'Last Train to Bay Ridge').click();
  await expect(songPage(app)).toHaveCount(1);
  await expect(songPage(app)).toHaveAttribute('aria-label', 'Last Train to Bay Ridge');
}

const twoPages = (app: App) =>
  app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane') && !document.documentElement.hasAttribute('data-bw-wide'));

test('The song beside the list plays on its page: its player is whole', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await playerOfThePage(app);
});

test('The song beside the list playing: tapping another song opens it at once', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await tapAnotherSong(app);
});

// The Duo's two pages: the reader on the trailing page, the player on it too.
test('@duo-book The Duo’s two pages: the song plays on its page, its player whole', async ({ app }) => {
  test.skip(!(await twoPages(app)), 'Duo two pages only');
  await playerOfThePage(app);
});

test('@duo-book The Duo’s two pages, playing: tapping another song opens it at once', async ({ app }) => {
  test.skip(!(await twoPages(app)), 'Duo two pages only');
  await tapAnotherSong(app);
});
