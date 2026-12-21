import { test, expect, type App } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';
import { isWide } from '../support/flows';
import { serveTrack } from '../support/practice';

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

/** Practice has its player in the reader (case 47); the mini player is the one outside it. */
const player = (app: App) => app.page.getByRole('region', { name: app.t('Practice player') });
const mini = (app: App) => app.page.getByRole('region', { name: app.t('Now playing') });
const reader = (app: App) => app.page.locator('.bw-fold-reader').filter({ visible: true });
const row = (app: App, title: string) => app.page.getByTestId('rep-song-row').filter({ hasText: title, visible: true }).first();

async function practiseFerryLights(app: App) {
  // The demo track as a hum the browsers can play: Stop is off while the recording can't load.
  await serveTrack(app);
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  await songPage(app).getByRole('button', { name: new RegExp(app.t('Practice')) }).filter({ visible: true }).first().click();
  await expect(reader(app)).toHaveAttribute('aria-label', new RegExp('Ferry Lights'));
  await expect(player(app)).toBeVisible({ timeout: 15_000 });
  await app.settle();
}

/** Points across the player (inside its rounded corners) that something else answers. */
const covered = (app: App) =>
  player(app).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const xs = [b.left + 28, b.left + b.width / 4, b.left + b.width / 2, b.right - b.width / 4, b.right - 28];
    const ys = [b.top + b.height / 2, b.top + 14, b.bottom - 14];
    const out: string[] = [];
    for (const x of xs)
      for (const y of ys) {
        const hit = document.elementFromPoint(x, y) as HTMLElement | null;
        if (!el.contains(hit)) out.push(`${Math.round(x)},${Math.round(y)} → ${hit?.closest('[class]')?.className.toString().slice(0, 50) ?? 'nothing'}`);
      }
    return out;
  });

/** The reader's song ends above its player: nothing of the song is under it. */
const readerEndsAbovePlayer = (app: App) =>
  app.page.evaluate(() => {
    const body = document.querySelector('.bw-fold-reader .bw-reader-body') as HTMLElement;
    const pl = document.querySelector('.bw-fold-reader .bw-practice-player') as HTMLElement;
    return body.getBoundingClientRect().bottom <= pl.getBoundingClientRect().top + 1;
  });

async function playerOverReader(app: App) {
  await practiseFerryLights(app);
  expect(await covered(app)).toEqual([]);
  expect(await readerEndsAbovePlayer(app)).toBe(true);
  const vp = app.page.viewportSize()!;
  const box = (await player(app).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
  // Its buttons answer where the reader is: Stop goes back to 0:00 and stays (case 47), X closes it.
  await player(app).getByRole('button', { name: app.t('Stop'), exact: true }).click();
  await expect(player(app)).toContainText('0:00 /');
  await player(app).getByRole('button', { name: app.t('Close the player') }).click();
  await expect(player(app)).toHaveCount(0);
}

async function tapAnotherSong(app: App) {
  await practiseFerryLights(app);
  await row(app, 'Paper Boats').click();
  await expect(reader(app)).toHaveCount(0);
  await expect(songPage(app)).toHaveCount(1);
  await expect(songPage(app)).toHaveAttribute('aria-label', 'Paper Boats');
  await expect(row(app, 'Paper Boats')).toHaveAttribute('aria-current', 'true');
  // The recording keeps playing, now in the mini player (the reader that had it is closed).
  await expect(mini(app)).toBeVisible();
  // And again.
  await row(app, 'Last Train to Bay Ridge').click();
  await expect(songPage(app)).toHaveCount(1);
  await expect(songPage(app)).toHaveAttribute('aria-label', 'Last Train to Bay Ridge');
}

const twoPages = (app: App) =>
  app.page.evaluate(() => document.documentElement.hasAttribute('data-bw-two-pane') && !document.documentElement.hasAttribute('data-bw-wide'));

test('Practice beside the list: the mini player stays over the reader', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await playerOverReader(app);
});

test('Practice beside the list: tapping another song opens it at once', async ({ app }) => {
  test.skip(!(await isWide(app)), 'tablet windows only');
  await tapAnotherSong(app);
});

// The Duo's two pages: the reader on the trailing page, the player on it too.
test('@duo-book Practice on the Duo’s two pages: the mini player stays over the reader', async ({ app }) => {
  test.skip(!(await twoPages(app)), 'Duo two pages only');
  await playerOverReader(app);
});

test('@duo-book Practice on the Duo’s two pages: tapping another song opens it at once', async ({ app }) => {
  test.skip(!(await twoPages(app)), 'Duo two pages only');
  await tapAnotherSong(app);
});
