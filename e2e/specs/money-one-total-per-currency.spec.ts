import { test, expect, type App } from '../fixtures';
import { addGigAbroad, ABROAD_TITLE } from '../support/abroad';

/**
 * Case 180 (feedback 12-20): one total per currency. The band plays one date abroad,
 * "Festival Lyon", saved in euros (€2,100; added by the spec, the demo stays in dollars). Analytics added it into "Booked" as dollars and
 * its profit row read "Fee $2,100.00". Now the dollar tiles leave it out, the euros get their
 * own totals, and the gig reads its fee in euros. Long rows of totals wrap on every device.
 */
const openAnalytics = async (app: App) => {
  await app.editDb((db) => addGigAbroad(db));
  await app.page.getByRole('button', { name: new RegExp(`^(${app.t('View Analytics')}|${app.t('Analytics')})$`, 'i') }).filter({ visible: true }).first().click();
  await app.settle();
};

test('@smoke Analytics: Booked in dollars and Booked in euros, never added together', async ({ app }) => {
  await openAnalytics(app);
  const booked = app.page.getByTestId('money-tile-booked').filter({ visible: true }).first();
  await expect(booked).toBeVisible();
  // 2026's booked gigs in dollars: 1800 + 3200 + 4500 + 1500 + 2200, never + 2100.
  await expect(booked).toContainText('$13,200.00');
  const euros = app.page.getByTestId('money-other-EUR').filter({ visible: true }).first();
  await expect(euros.getByTestId('money-other-booked')).toContainText('€2,100.00');
  await expect(app.page.getByTestId('money-overview').filter({ visible: true }).first()).not.toContainText('$15,300');
  await app.check('Analytics with a gig in euros');
});

test('the gig in euros reads its fee in euros', async ({ app }) => {
  await openAnalytics(app);
  const row = app.page.getByTestId('money-profit-row').filter({ hasText: ABROAD_TITLE }).first();
  await row.scrollIntoViewIfNeeded().catch(() => {});
  // The profit card shows the latest five; the gig abroad may be behind "Show all".
  if (!(await row.isVisible())) {
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Show all {count}', { count: '__N__' }).replace('__N__', '\\d+')}$`) }).filter({ visible: true }).first().click();
  }
  await expect(row).toContainText('€2,100.00');
  await expect(row).not.toContainText('$2,100.00');
});
