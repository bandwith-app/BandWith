import { test, expect, type App } from '../fixtures';
import { addGigAbroad } from '../support/abroad';

/**
 * Case 186 (feedback 12-20): Calendar › Past events said "Earned 2026" counting the gigs the
 * client had not paid yet. Now the year is "Received" (paid gigs in full, else the deposit in)
 * and "Still to collect" (earlier years' unpaid gigs too: review L8). A gig abroad in euros (added by the spec) is never added in: it is listed
 * apart.
 *
 * "Received" is what came in during the year, on the day it came in, as Analytics' "Money in":
 * the deposit of a gig still to play counts too, and the one kept from a cancelled gig.
 *
 * Demo, 16 Nov 2026: Summer Fest paid $1,500; Montauk $2,200 with the $700 deposit in; the
 * $960 deposit of the wedding still to play.
 */
const openPastEvents = async (app: App) => {
  await app.editDb((db) => addGigAbroad(db));
  await app.tab('Calendar');
  await app.page.getByRole('button', { name: new RegExp(app.t('Past events archive'), 'i') }).filter({ visible: true }).last().click();
  await app.settle();
};
const metric = (app: App, label: string) => app.page.getByRole('img', { name: new RegExp(`^${app.t(label, { year: 2026 })}: `) }).filter({ visible: true }).first();

test('@smoke Past events: received and still to collect, apart', async ({ app }) => {
  await openPastEvents(app);
  await expect(metric(app, 'Received in {year}')).toHaveAttribute('aria-label', `${app.t('Received in {year}', { year: 2026 })}: $3.2K`);
  await expect(metric(app, 'Still to collect')).toHaveAttribute('aria-label', `${app.t('Still to collect')}: $1.5K`);
  await expect(app.page.getByTestId('past-other-currencies').filter({ visible: true }).first()).toContainText('€2,100');
  await expect(app.page.getByRole('img', { name: new RegExp(`^${app.t('Earned')}:`) })).toHaveCount(0);
  await app.check('Past events with received and still to collect');
});

test('a gig the client has not paid is never received', async ({ app }) => {
  await app.editDb((db) => {
    const fest = db.events.find((e) => e.title === 'Summer Fest Opening')!;
    fest.payment_status = 'pending';
    fest.deposit_paid = false;
  });
  await openPastEvents(app);
  // Only the deposits of Montauk and the wedding came in; Summer Fest and the rest of Montauk are still to collect.
  await expect(metric(app, 'Received in {year}')).toHaveAttribute('aria-label', `${app.t('Received in {year}', { year: 2026 })}: $1.7K`);
  await expect(metric(app, 'Still to collect')).toHaveAttribute('aria-label', `${app.t('Still to collect')}: $3K`);
});

test('the deposit kept from a cancelled gig stays received, and nothing of it is to collect', async ({ app }) => {
  await app.editDb((db) => {
    const montauk = db.events.find((e) => Number(e.fee) === 2200 && e.deposit_paid)!;
    montauk.status = 'cancelled';
  });
  await openPastEvents(app);
  await expect(metric(app, 'Received in {year}')).toHaveAttribute('aria-label', `${app.t('Received in {year}', { year: 2026 })}: $3.2K`);
  await expect(metric(app, 'Still to collect')).toHaveAttribute('aria-label', `${app.t('Still to collect')}: $0`);
});
