import { test, expect, type App } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openReadyRow, openRepertoire, openSong } from '../support/songs';

/** Words changed after the lines were timed: "Ready to play" says so and opens the editor on Track (track.spec.ts has the page). */

async function liveV2(app: App) {
  await app.page.evaluate(() => localStorage.setItem('bw-live-v2', 'on'));
}
const syncRow = (app: App) => app.page.locator('[data-editor-step="timing"] button').filter({ visible: true });

test('@smoke the words changed after a sync: Ready to play asks for a new one', async ({ app }) => {
  await liveV2(app);
  await app.editDb((db) => {
    const song = db.songs.find((s) => s.title === 'Ferry Lights')!;
    song.lyrics = `${song.lyrics}\nOne more time around`;
  });
  await openRepertoire(app);
  await openSong(app, 'Ferry Lights');
  const row = await openReadyRow(app);
  await expect(row).toContainText(app.t('1 thing to fix'));
  await row.click();
  await app.settle();
  const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('Ready to play'))) }).filter({ visible: true });
  await expect(sheet).toContainText(app.t('Lines need a new sync: the words changed.'));
  await expect(sheet).toContainText(app.t('Check where the lyrics come in, in Track.'));
  await app.check('Ready to play: lines need a new sync');
  // The fix opens the editor on Track.
  await sheet.getByRole('button', { name: app.t('Check where the lyrics come in, in Track.') }).click();
  await app.settle();
  await expect(syncRow(app)).toBeFocused();
  await expect(syncRow(app)).toBeInViewport({ ratio: 0.99 });
  await app.check('Editor: Track in view');
});

test.describe('as a member', () => {
  test.use({ role: 'member' });

  test('no Track box on the song page', async ({ app }) => {
    await liveV2(app);
    await openRepertoire(app);
    await openSong(app, 'Ferry Lights');
    await expect(app.page.locator('[data-editor-step="timing"]')).toHaveCount(0);
  });
});
