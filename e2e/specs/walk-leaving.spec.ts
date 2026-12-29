import { test, expect } from '../fixtures';
import { shot } from '../support/b2';
import { escapeRe } from '../support/flows';
import { openHub, openHubPage } from '../support/hub';

/**
 * Walk 12-27: making an admin asks once (H8); leaving says what is open (H2),
 * and your own pay stays in My money after it (C1). `BW_LANG=de` for German.
 */
test.use({ lang: (process.env.BW_LANG || 'en') as 'en' });

test('@smoke walk: ask before making an admin; leaving keeps your own pay', async ({ app }) => {
  const { page } = app;
  await openHubPage(app, 'Members');
  await page.getByRole('button', { name: app.t('Actions for {name}', { name: 'Marta C.' }) }).click();
  await page.getByRole('button', { name: app.t('Make admin') }).filter({ visible: true }).last().click();
  const ask = page.getByRole('dialog', { name: app.t('Make {name} an admin?', { name: 'Marta C.' }) });
  await expect(ask).toBeVisible();
  await shot(app, `walk-make-admin-${app.locale}`);
  await ask.getByRole('button', { name: app.t('Cancel') }).click();

  await app.setRole('member');
  await openHubPage(app, 'Members');
  await page.getByRole('button', { name: new RegExp(escapeRe('Leo M.')) }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: app.t('Leave band') }).filter({ visible: true }).first().click();
  const leave = page.getByRole('dialog').filter({ hasText: app.t('The band will be told.') });
  await expect(leave).toBeVisible();
  await expect(leave.getByRole('list', { name: app.t('Dates you said yes to') })).toBeVisible();
  await shot(app, `walk-leave-${app.locale}`);
  await leave.getByRole('button', { name: app.t('Leave band') }).click();
  await expect(leave).toHaveCount(0);

  await app.settle();
  await openHub(app);
  await page.getByRole('button', { name: new RegExp(`^${escapeRe(app.t('My money'))}`) }).filter({ visible: true }).first().click();
  await expect(page.getByTestId('my-money')).toContainText('Velvet Static');
  await shot(app, `walk-my-money-after-${app.locale}`);
});

// Second walk H5 and H1: the subs of the gig, the list of gigs still there after, and Home says who left.
test('@smoke second walk: after removing someone, Find a sub and back', async ({ app }) => {
  const { page } = app;
  await openHubPage(app, 'Members');
  await page.getByRole('button', { name: app.t('Actions for {name}', { name: 'Marta C.' }) }).click();
  await page.getByRole('button', { name: app.t('Remove from band') }).filter({ visible: true }).last().click();
  await page.getByRole('button', { name: app.t('Remove'), exact: true }).filter({ visible: true }).click();
  const list = page.getByRole('list', { name: app.t('Gigs that need a sub') });
  await expect(list).toBeVisible();
  await shot(app, `walk2-removed-${app.locale}`);
  await list.getByRole('button').first().click();
  await expect(list).toBeHidden();
  await app.settle();
  await shot(app, `walk2-find-sub-${app.locale}`);
  // Back: the subs, then the gig; the list is where it was left.
  await page.goBack();
  await app.settle();
  await page.goBack();
  await expect(list).toBeVisible();
  await shot(app, `walk2-list-back-${app.locale}`);
  await page.getByRole('button', { name: app.t('Done'), exact: true }).filter({ visible: true }).click();
  // The two-screen Duo keeps a second page beside the list: Home is looked at on the other sizes.
  if (test.info().project.name.startsWith('duo')) return;
  await page.goBack();
  await app.settle();
  await page.getByRole('button', { name: app.t('Home'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  // Home says who can't make those gigs, and why.
  await expect(page.getByText(app.t('{name} is no longer in the band', { name: 'Marta' })).first()).toBeVisible();
  await shot(app, `walk2-home-${app.locale}`);
  // Third walk P1: the next gig card and the Lineup box say the same, never "can't be there".
  for (const words of ['{names} can’t be there', "{name} can't make it"]) {
    await expect(page.getByText(app.t(words, { name: 'Marta C.', names: 'Marta C.' }))).toHaveCount(0);
  }
  // The card says it on a phone; with a right side, the Lineup box does.
  const box = page.getByTestId('day-lineup').filter({ visible: true });
  const said = (await box.count()) ? box.first().getByText(app.t('No longer in the band')) : page.getByText(app.t('{name} is no longer in the band', { name: 'Marta C.' })).filter({ visible: true }).first();
  await expect(said).toBeVisible();
});
