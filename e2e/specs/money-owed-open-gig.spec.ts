import { test, expect, type App } from '../fixtures';

/**
 * Case 178 (feedback 12-20): Analytics › Clients who owe leads to the gig. A client with no quote
 * (Alex Rivera, Montauk) had no action and no row could be tapped. Now a tap on a row opens the
 * gig ("Open the gig"); a client with a quote keeps "Ask for the balance". And the balance sheet
 * opened from here offers "Set up payments" when the band has no bank details, as the one opened
 * from the gig does.
 */
const openAnalytics = async (app: App) => {
  await app.page.getByRole('button', { name: new RegExp(`^(${app.t('View Analytics')}|${app.t('Analytics')})$`, 'i') }).filter({ visible: true }).first().click();
  await app.settle();
};
const owingRow = (app: App, client: string) => app.page.getByTestId('money-owing-row').filter({ visible: true, hasText: client }).first();

test('a client with no quote: "Open the gig" opens the gig', async ({ app }) => {
  await openAnalytics(app);
  const row = owingRow(app, 'Alex Rivera');
  await row.scrollIntoViewIfNeeded();
  await expect(row.getByRole('button', { name: app.t('Ask for the balance') })).toHaveCount(0);
  await row.getByRole('button', { name: app.t('Open the gig') }).click();
  await app.settle();
  await expect(app.page.getByRole('heading', { name: 'Private party — Montauk' }).filter({ visible: true }).first()).toBeVisible();
  await app.check('gig opened from Clients who owe');
});

test('a client with a quote keeps "Ask for the balance"; with no bank details the sheet offers "Set up payments"', async ({ app }) => {
  await app.editDb((db) => {
    db.bands[0].pricing_settings = { currency: 'USD', default_vat_rate: 0 };
  });
  await openAnalytics(app);
  const row = owingRow(app, 'Emma Parker');
  await row.scrollIntoViewIfNeeded();
  await expect(row.getByRole('button', { name: app.t('Open the gig') })).toBeVisible();
  await row.getByRole('button', { name: app.t('Ask for the balance') }).click();
  await app.settle();
  await expect(app.page.getByRole('button', { name: app.t('Set up payments') }).filter({ visible: true }).first()).toBeVisible();
  await app.check('balance sheet from Analytics, no bank details');
});
