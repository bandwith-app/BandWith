import { test, expect } from '../fixtures';
import { escapeRe } from '../support/flows';
import { openHub } from '../support/hub';

/**
 * Signing out with no internet (owner, 12-11): getting back in needs the
 * network, and the sign-out empties this phone. Asked first, "Stay signed in"
 * or "Sign out anyway"; the sheet fits every screen (phone, Duo postures,
 * iPad), and staying keeps the person signed in.
 */
test('@smoke signing out with no internet asks first, and staying keeps me signed in', async ({ app, context }) => {
  await openHub(app, 'you');
  await context.setOffline(true);
  const signOutRow = app.page
    // "Sign out", or "Sign out (email)" when the hub shows the email.
    .getByRole('button', {
      name: new RegExp(`^(${escapeRe(app.t('Sign out'))}$|${escapeRe(app.t('Sign out ({email})', { email: '§' }).split('§')[0])})`),
    })
    .filter({ visible: true })
    .first();
  await signOutRow.scrollIntoViewIfNeeded();
  await signOutRow.click();
  const sheet = app.page.getByRole('dialog', { name: app.t('No internet') });
  await expect(sheet).toBeVisible();
  await app.settle();
  const viewport = app.page.viewportSize()!;
  for (const name of ['Stay signed in', 'Sign out anyway']) {
    const button = sheet.getByRole('button', { name: app.t(name), exact: true });
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.x, name).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, name).toBeLessThanOrEqual(viewport.width + 1);
    expect(box.y + box.height, name).toBeLessThanOrEqual(viewport.height + 1);
  }
  await app.check('no internet before sign-out');

  await sheet.getByRole('button', { name: app.t('Stay signed in'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await context.setOffline(false);
  // Still signed in: the hub and its sign-out row are still there.
  await expect(signOutRow).toBeVisible();
});
