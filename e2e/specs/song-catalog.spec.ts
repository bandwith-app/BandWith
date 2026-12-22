import { test, expect } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openHub } from '../support/hub';

/**
 * Q2 (plan "live v2 & feedback"): the Repertoire no longer offers to load
 * 700+ songs at once. Typing a title or an artist in Add song suggests songs
 * from the built-in list; picking one fills in the form, nothing is saved
 * until the song is added.
 */
test.describe('Add song suggests songs from our list', () => {
  test.use({ role: 'admin' });

  test('@smoke typing a few letters suggests songs; picking one fills title and artist', async ({ app }) => {
    await openHub(app);
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Repertoire')}:`, 'i') }).first().click();
    await app.settle();
    await expect(app.page.getByRole('button', { name: /700\+/ })).toHaveCount(0);

    await app.page.getByRole('button', { name: app.t('Add song'), exact: true }).filter({ visible: true }).first().click();
    await app.settle();
    // Dec 20 feedback case 43: an admin first chooses how to start.
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Write it')}`) }).filter({ visible: true }).first().click();
    const title = app.page.getByLabel(new RegExp(escapeRe(app.t('Song title *')), 'i')).filter({ visible: true }).first();
    await title.fill('brights');
    const list = app.page.getByTestId('catalog-suggestions').filter({ visible: true }).first();
    const pick = list.getByRole('button', { name: 'Mr. Brightside by The Killers' });
    await expect(pick).toBeVisible();
    await app.check('song suggestions under the title');

    await pick.click();
    await expect(title).toHaveValue('Mr. Brightside');
    await expect(app.page.getByLabel(app.t('Original artist')).filter({ visible: true }).first()).toHaveValue('The Killers');
    await expect(app.page.getByTestId('catalog-suggestions').filter({ visible: true })).toHaveCount(0);
    await app.check('song form filled from the list');

    // Song editor redesign (12-15): one short sheet; saving opens the new song's page.
    const sheet = app.page.getByRole('dialog', { name: app.t('Add song', { context: 'title' }) }).filter({ visible: true });
    await sheet.getByRole('button', { name: app.t('More options'), exact: true }).click();
    await sheet.getByRole('button', { name: app.t('Learning'), exact: true }).click();
    await sheet.getByRole('button', { name: app.t('Add song'), exact: true }).click();
    await app.settle();
    const songPage = app.page.getByTestId('song-page').filter({ visible: true });
    await expect(songPage).toBeVisible();
    await expect(songPage.getByRole('heading', { name: 'Mr. Brightside' })).toBeVisible();
    await app.check('new song page after adding');
  });
});
