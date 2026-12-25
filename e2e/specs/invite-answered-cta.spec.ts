import { test, expect } from '../fixtures';

/**
 * Final total audit 12-18 proof round: an invitation already answered shows the answer, and
 * it can be changed: the control is whole on screen, on every device profile.
 */
const EV = 'e2e00000-0000-4000-8000-0000000d0719';
const TITLE = 'Harbor Lights';

test.describe('member', () => {
  test.use({ role: 'member' });

  test('an answered invitation: changing the answer is whole on screen @smoke', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const band = db.band_members.find((m) => m.user_id === me)!.band_id as string;
      const admin = db.band_members.find((m) => m.band_id === band && m.role === 'admin')?.user_id ?? me;
      const now = new Date().toISOString();
      db.events.push({
        id: EV, band_id: band, title: TITLE, event_type: 'gig', status: 'confirmed', event_date: '2027-01-16', date: '2027-01-16',
        start_time: '21:00', end_time: null, venue: 'Harbor Lights Bar', venue_name: 'Harbor Lights Bar', venue_city: 'Brooklyn',
        fee: 0, price: 0, currency: 'USD', notes: null, created_by: admin, created_at: now, updated_at: now, payment_status: 'pending',
      });
      db.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000e0719', created_at: now, event_id: EV, user_id: me, role: null, fee: 150, status: 'declined', responded_at: now });
      db.notifications = db.notifications.filter((n) => n.priority !== 'high');
      db.notifications.push({
        id: 'e2e00000-0000-4000-8000-0000000f0719', user_id: me, band_id: band, type: 'event_invite', title: `Gig invitation: ${TITLE}`,
        body: 'Are you in?',
        data: { event_id: EV, event_title: TITLE, event_date: '2027-01-16', event_time: '21:00', event_type: 'gig', requires_rsvp: true },
        read: false, priority: 'normal', reference_id: EV, reference_type: 'event', created_at: now,
      });
    });
    await app.page.reload();
    await app.settle();
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}`) }).filter({ visible: true }).first().click();
    // 2.0: the row says the answer; a tap on it opens the answer to change (a gig I can't make is off my calendar).
    const row = app.page.locator('[data-inbox-row="answered"]').filter({ hasText: TITLE }).filter({ visible: true }).first();
    await expect(row.getByTestId('inbox-row-status')).toHaveText(app.t("You said you can't"));
    await row.locator('[data-card-primary]').click();
    const change = app.page.getByRole('radio', { name: app.t("I'm in"), exact: true }).filter({ visible: true }).first();
    await expect(change).toBeVisible();
    await app.settle();
    const box = (await change.boundingBox())!;
    const width = app.page.viewportSize()!.width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await app.check('answered invitation');
  });
});
