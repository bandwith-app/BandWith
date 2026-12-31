import { test, expect } from '../fixtures';
import { lastTabName } from '../support/tabs';
import { hubRow, openHub } from '../support/hub';
import { escapeRe } from '../support/flows';

/**
 * Deleting an account made with Sign in with Apple (App Store guideline
 * 5.1.1(v)). In a browser the account goes as before, and the dialog says
 * where to remove BandWith in the Apple Account. The iPhone and iPad sheet is
 * in SettingsView.deleteApple.test.tsx. The dialog got longer: on the closed
 * Duo and a phone on its side all of it must stay reachable.
 */
test('an Apple account: told where to remove BandWith, everything in reach, then deleted', async ({ app }) => {
  await app.page.addInitScript(() => localStorage.setItem('bw-e2e-apple-delete', '1'));
  // Another admin stays in the band, so nothing has to be handed over first.
  await app.editDb((db, { me }) => {
    db.band_members.find((m) => m.user_id !== me)!.role = 'admin';
  });
  await openHub(app, 'you');
  await hubRow(app, 'Settings & account').click();
  await app.settle();
  await app.page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Privacy & account'))}`) }).filter({ visible: true }).first().click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Delete account'), exact: true }).filter({ visible: true }).first().click();

  const dialog = app.page.getByRole('dialog', { name: app.t('Delete account?') });
  await expect(dialog).toContainText(app.t('BandWith stays in your Apple Account until you remove it: account.apple.com › Sign-In & Security › Sign in with Apple.'));
  await app.settle();
  // The card never leaves the screen: what doesn't fit scrolls inside it.
  const box = (await dialog.boundingBox())!;
  const height = await app.page.evaluate(() => window.innerHeight);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  await app.check('Delete account, made with Apple');

  await dialog.getByLabel(app.t('Type DELETE to confirm')).fill('DELETE');
  await dialog.getByRole('button', { name: app.t('Delete'), exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(app.page.getByRole('button', { name: lastTabName(app.t) })).toHaveCount(0);
});
