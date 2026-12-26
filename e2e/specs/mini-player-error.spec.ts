import { test, expect, type App } from '../fixtures';
import { leaveSong } from '../support/practice';
import { openRepertoire, openSong, openSongMenus, playRecording, songPage } from '../support/songs';

/**
 * Owner 12-02 (iPad, three panes): the mini player's error read "Can't play
 * this Drive file. In Google Drive,…" and the rest was cut off. Drive answers
 * 403 to an <audio> from any other site, so in a browser a Drive recording
 * can't play: the whole message shows, wrapped, inside the screen, and on a
 * two-page Duo the player stays on one page, never across the fold.
 *
 * Repertoire 2.0: on the song's own page the message is on the page (the mini
 * player stays out of the way there); leaving the page, the mini player says it.
 */

const DRIVE = 'https://drive.google.com/file/d/1abcdefghijklmnopqrstu/view';

async function paperBoatsOnDrive(app: App) {
  const { page } = app;
  // What Drive answers an <audio> from another site.
  await page.route('**://drive.usercontent.google.com/**', (r) => r.fulfill({ status: 403, contentType: 'text/html', body: '<html>403</html>' }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('bw-demo-db-v7')), { timeout: 30_000 }).toBe(true);
  await page.evaluate((url) => {
    const k = 'bw-demo-db-v7';
    const db = JSON.parse(localStorage.getItem(k) || '{}');
    db.songs.find((x: { title: string }) => x.title === 'Paper Boats').audio_url = url;
    localStorage.setItem(k, JSON.stringify(db));
  }, DRIVE);
  await page.reload();
  await app.settle();
}

test('@smoke a Drive recording that can’t play: the whole message, inside the screen, on one page', async ({ app }) => {
  await paperBoatsOnDrive(app);
  await openRepertoire(app);
  // The song page's button (the list's play button is on phones only).
  await openSong(app, 'Paper Boats');
  await playRecording(app);

  const msg = app.t("Google Drive doesn't let other sites play its files. Open it in Drive, or upload the recording (MP3, M4A…) to the song.");
  const player = app.page.getByRole('region', { name: app.t('Now playing') });
  // On its page: the whole message, and the link.
  await openSongMenus(app);
  const said = songPage(app).locator('[data-song-error]');
  await expect(said.getByRole('alert')).toHaveText(msg, { timeout: 15_000 });
  await app.settle();
  expect(await said.getByRole('alert').evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis')).toBe(true);
  await expect(said.getByRole('button', { name: app.t('Open the link') })).toBeInViewport({ ratio: 0.99 });
  await expect(player).toHaveCount(0);
  await app.check('song page, Drive error');
  await leaveSong(app);
  await app.settle();
  if ((await player.count()) === 0) {
    // One page at a time: a song closed is over. The list's own Play button plays it in the mini player.
    const again = app.page.getByRole('button', { name: app.t('Play {title}', { title: 'Paper Boats' }), exact: true }).filter({ visible: true });
    // A tablet's list has no Play (its rows open the song beside it): the message is on the song's page, checked above.
    if ((await again.count()) === 0) return;
    await again.first().click();
  }
  const alert = player.getByRole('alert');
  await expect(alert).toHaveText(msg, { timeout: 15_000 });
  await app.settle();

  // Not cut: no ellipsis, every line inside the card and the card inside the screen.
  expect(await alert.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis')).toBe(true);
  const vp = app.page.viewportSize()!;
  const box = (await player.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
  const a = (await alert.boundingBox())!;
  expect(a.y + a.height).toBeLessThanOrEqual(box.y + box.height + 1);

  // A two-page Duo (not a tablet): on one page, not across the fold. Played from the list, it is over the list.
  const trailingX = await app.page.evaluate(() => {
    const root = document.documentElement;
    if (!root.hasAttribute('data-bw-two-pane') || root.hasAttribute('data-bw-wide')) return null;
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:var(--bw-pane-trailing-x);top:0;width:1px;height:1px';
    document.body.appendChild(probe);
    const x = probe.getBoundingClientRect().left;
    probe.remove();
    return x;
  });
  if (trailingX !== null) expect(box.x >= trailingX - 1 || box.x + box.width <= trailingX + 1, `on one page: ${box.x}..${box.x + box.width}, the other starts at ${trailingX}`).toBe(true);

  // It still offers to open the link, and Stop closes it.
  await expect(player.getByRole('button', { name: app.t('Open the link') })).toBeVisible();
  // Nothing covers it (on an upright iPad the song page sat above it).
  expect(
    await player.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }),
  ).toBe(true);
  await app.check('mini player, Drive error');
  await player.getByRole('button', { name: app.t('Close the player') }).click();
  await expect(player).toHaveCount(0);
});
