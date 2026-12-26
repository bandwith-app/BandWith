import { test, expect } from '../fixtures';
import { hubRow, openHub } from '../support/hub';

/**
 * Q2 (plan "live v2 & feedback"): the Repertoire no longer offers to load
 * 700+ songs at once. Typing a title or an artist in Add song suggests songs
 * from the built-in list; picking one fills in the title and the artist,
 * nothing is saved until Save.
 */
test.describe('Add song suggests songs from our list', () => {
  test.use({ role: 'admin' });

  test('@smoke typing a few letters suggests songs; picking one fills title and artist', async ({ app }) => {
    await openHub(app);
    await hubRow(app, 'Repertoire').click();
    await app.settle();
    await expect(app.page.getByRole('button', { name: /700\+/ })).toHaveCount(0);

    await app.page.getByRole('button', { name: app.t('Add song'), exact: true }).filter({ visible: true }).first().click();
    await app.settle();
    // 2.0: Add song opens on its page, ready to write the title; the rest is optional.
    const add = app.page.getByTestId('song-add-page');
    const title = add.getByRole('textbox', { name: app.t('Title'), exact: true });
    await expect(title).toBeFocused();
    await title.fill('brights');
    const list = add.getByTestId('catalog-suggestions');
    const pick = list.getByRole('button', { name: 'Mr. Brightside by The Killers' });
    await expect(pick).toBeVisible();
    await app.check('song suggestions under the title');

    await pick.click();
    await expect(title).toHaveValue('Mr. Brightside');
    await expect(add.getByRole('textbox', { name: app.t('Artist'), exact: true })).toHaveValue('The Killers');
    await expect(list).toHaveCount(0);
    await app.check('song form filled from the list');
    // Nothing is in the repertoire until it is saved.
    const saved = async () => (await app.readDb()).songs.filter((s) => s.title === 'Mr. Brightside').map((s) => [s.artist, s.status]);
    expect(await saved()).toEqual([]);

    await add.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(add).toHaveCount(0);
    await expect.poll(saved).toEqual([['The Killers', 'learning']]);
    // The list goes to the new song.
    const row = app.page.getByTestId('rep-song-row').filter({ visible: true }).filter({ hasText: 'Mr. Brightside' });
    await expect(row).toBeInViewport();
    await app.check('the list with the new song');
  });
});
