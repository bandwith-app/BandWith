import { test, expect } from '../fixtures';

/**
 * Case 181 (feedback 12-20): an invitation opened from the notifications showed "Your fee $200"
 * for a gig saved in euros in a dollar band (the invite carries no currency; the gig's saved one
 * was not read there). Now it reads the gig's own currency, and a gig with none saved falls back
 * to the band's.
 */
const EV = 'e2e00000-0000-4000-8000-0000000d0181';
const TITLE = 'Festival Lyon Encore';

test.describe('member', () => {
  test.use({ role: 'member' });

  for (const saved of ['EUR', null] as const) {
    test(`the invitation shows the fee in the gig's currency (${saved ?? 'none saved'})`, async ({ app }) => {
      await app.editDb((db, { me }) => {
        const band = db.band_members.find((m) => m.user_id === me)!.band_id as string;
        const admin = db.band_members.find((m) => m.band_id === band && m.role === 'admin')?.user_id ?? me;
        const now = new Date().toISOString();
        db.events.push({
          id: EV, band_id: band, title: TITLE, event_type: 'gig', status: 'confirmed', event_date: '2027-01-23', date: '2027-01-23',
          start_time: '20:00', end_time: null, venue: 'Riverside Stage', venue_name: 'Riverside Stage', venue_city: 'Lyon',
          fee: 2100, price: 2100, currency: saved, notes: null, created_by: admin, created_at: now, updated_at: now, payment_status: 'pending',
        });
        db.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000e0181', created_at: now, event_id: EV, user_id: me, role: null, fee: 200, status: 'pending', responded_at: null });
        db.notifications = db.notifications.filter((n) => n.priority !== 'high');
        db.notifications.push({
          id: 'e2e00000-0000-4000-8000-0000000f0181', user_id: me, band_id: band, type: 'event_invite', title: `Gig invitation: ${TITLE}`,
          body: 'Are you in?',
          // No currency in the invite: the gig's saved one decides.
          data: { event_id: EV, event_title: TITLE, event_date: '2027-01-23', event_time: '20:00', event_type: 'gig', member_fee: 200, requires_rsvp: true },
          read: false, priority: 'normal', reference_id: EV, reference_type: 'event', created_at: now,
        });
      });
      await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
      // The row has the gig's name; its words open the invitation.
      await app.page.locator('[data-inbox-row] [data-card-primary]').filter({ hasText: TITLE, visible: true }).first().click();
      await app.settle();
      const fee = saved === 'EUR' ? '€200' : '$200';
      await expect(app.page.getByText(fee, { exact: true }).filter({ visible: true }).first()).toBeVisible();
      if (saved === 'EUR') await expect(app.page.getByText('$200', { exact: true }).filter({ visible: true })).toHaveCount(0);
      await app.check('gig invitation in the gig currency');
    });
  }
});
