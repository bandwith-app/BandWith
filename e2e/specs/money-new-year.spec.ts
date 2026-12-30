import { test, expect, type App } from '../fixtures';
import { hubRow, openHub } from '../support/hub';
import { openMoneyPage } from '../support/money';

/**
 * Walk of Dec 27, F2: on January 1 the money of December's gigs left the totals ("Owed to you: $0" with a gig of
 * Dec 22 still unpaid). What is owed is never cut by a year: the year only picks the history. The same demo band on
 * Dec 31, Jan 1 and Jan 10: its private party in Montauk, 19 days ago, has $1,500 still to come from the client.
 */
const MONTAUK = 'Private party — Montauk';

/** The musician of the demo (Leo) hasn't been paid for Montauk either: $300 more, beside the $300 of Uptown Fest. */
const notPaidYet = (app: App) =>
  app.editDb((db, { me }) => {
    const gig = db.events.find((e) => e.title === MONTAUK)!;
    const mine = db.event_members.find((m) => m.event_id === gig.id && m.user_id === me)!;
    Object.assign(mine, { paid_at: null, paid_on: null, paid_method: null, paid_note: null, received_at: null });
  });

for (const [day, clock] of [
  ['Dec 31', '2026-12-31T12:00:00-05:00'],
  ['Jan 1', '2027-01-01T10:00:00-05:00'],
  ['Jan 10', '2027-01-10T10:00:00-05:00'],
] as const) {
  test.describe(day, () => {
    test.use({ clock });

    test(`F2: on ${day} the band still sees who owes it`, async ({ app }) => {
      await openMoneyPage(app);
      const owing = app.page.getByTestId('money-owing').filter({ visible: true }).first();
      await expect(owing.getByRole('listitem').filter({ hasText: MONTAUK })).toContainText('$1,500');
    });

    test(`F2: on ${day} My money still has what the band owes me`, async ({ app }) => {
      await notPaidYet(app);
      await openHub(app, 'you');
      await hubRow(app, 'My money').click();
      await app.settle();
      const sheet = app.page.getByTestId('my-money').filter({ visible: true }).last();
      await expect(sheet.getByText(MONTAUK).filter({ visible: true }).first()).toBeVisible();
      // Drawn in dots: the sum is the picture's name.
      await expect(sheet.getByTestId('my-money-total').filter({ visible: true }).first().getByRole('img', { name: '$600', exact: true })).toBeVisible();
      await app.check(`My money on ${day}`);
    });
  });
}
