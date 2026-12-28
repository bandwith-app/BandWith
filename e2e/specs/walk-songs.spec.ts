import { test, expect } from '../fixtures';
import { openRepertoire } from '../support/songs';
import { openSetlist } from '../support/practice';

/** The walk "bring my songs in" (made-up songs): a list pasted from a chat, and next week's set from this one. */
test.describe('walk: bringing songs in', () => {
  test.use({ role: 'admin' });

  test('@smoke a list of songs is pasted, read and imported', async ({ app }) => {
    await openRepertoire(app);
    await app.page.getByRole('button', { name: app.t('Options'), exact: true }).filter({ visible: true }).first().click();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Paste a list')}`) }).click();
    await app.settle();
    const paste = app.page.getByRole('dialog', { name: app.t('Paste a list') });
    await paste.getByRole('textbox').fill('[12/27/26, 9:14 PM] Marco: 1) Lantern Pier - The Ferrymen\n- Signal Hill - The Ferrymen');
    await app.check('Paste a list: the text');
    await paste.getByRole('button', { name: app.t('See songs') }).click();
    await expect(app.page.getByText(app.t('Chat dates, names and marks were removed.'))).toBeVisible();
    await app.check('Paste a list: what will be added');
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Import')}`) }).filter({ visible: true }).last().click();
    await expect(app.page.getByTestId('rep-song-row').filter({ hasText: 'Lantern Pier', visible: true }).first()).toBeVisible();
  });

  test('@smoke a setlist is duplicated, and the copy is the one open', async ({ app }) => {
    const panel = await openSetlist(app, 'Rooftop set');
    await panel.getByRole('button', { name: app.t('Options'), exact: true }).first().click();
    await app.page.getByRole('button', { name: app.t('Duplicate setlist') }).click();
    await expect(app.page.getByText(app.t('{name} (copy)', { name: 'Rooftop set' })).filter({ visible: true }).first()).toBeVisible();
    await app.check('Duplicate setlist: the copy');
  });
});
