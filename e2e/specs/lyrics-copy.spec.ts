import { test, expect } from '../fixtures';
import { openRepertoire, openSong, songPage } from '../support/songs';

/**
 * Partner 12-02 ("copy/paste problems"): holding a line of the lyrics opens
 * the line's own menu instead of the phone's text selection, so the lyrics
 * could not be copied. The same menu copies the line or all the lyrics.
 */
test('@smoke holding a line of the lyrics offers Copy line and Copy all lyrics', async ({ app }) => {
  await openRepertoire(app);
  await openSong(app, 'Paper Boats');
  const line = songPage(app).getByText('Lanterns in the', { exact: false }).filter({ visible: true }).first();
  await line.scrollIntoViewIfNeeded();
  const box = (await line.boundingBox())!;
  await app.page.mouse.move(box.x + 8, box.y + box.height / 2);
  await app.page.mouse.down();
  await app.page.waitForTimeout(700);
  await app.page.mouse.up();
  await app.settle();

  // "Note on this line" became "This line": playing from it, a note, and copying are together.
  const menu = app.page.getByRole('dialog', { name: app.t('This line') });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: app.t('Copy all lyrics') })).toBeVisible();
  await menu.getByRole('button', { name: app.t('Copy line') }).click();
  // Copied, or (a browser that refuses the clipboard) the way to copy by hand: never silence.
  await expect(
    menu.getByRole('button', { name: app.t('Copied') }).or(menu.getByText(app.t('Could not copy. Turn off My notes, then select the text.'))),
  ).toBeVisible();
  await app.check('song page, hold menu with copy');
});
