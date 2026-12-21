import { test, expect } from '../fixtures';
import { hubRow, openHub } from '../support/hub';

/**
 * Case 187 (feedback 12-20): "My money" listed this year and last only, one band at a time;
 * older years only through "Another period" with typed dates. Now the year chooser has every
 * year with gigs (the demo's Brooklyn Bowl Holiday Show, two years back) and a member of
 * several bands picks one of them or "All bands", with a line per band.
 */
const OWLS = 'e2e00000-0000-4000-8000-0000000b0187';
const OWLS_GIG = 'e2e00000-0000-4000-8000-0000000d0187';

test.describe('member', () => {
  test.use({ role: 'member' });

  test('every year with gigs is in the chooser', async ({ app }) => {
    await openHub(app);
    await hubRow(app, 'My money').click();
    await app.settle();
    const years = app.page.getByRole('group', { name: app.t('Year') }).filter({ visible: true }).first();
    await years.getByRole('button', { name: '2024', exact: true }).click();
    await expect(app.page.getByText('Brooklyn Bowl Holiday Show').filter({ visible: true }).first()).toBeVisible();
    await app.check('My money, an older year');
  });

  test('@smoke a member of two bands: one band or all of them, a line per band', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const own = db.band_members.find((m) => m.user_id === me)!;
      const now = new Date().toISOString();
      db.bands.push({ ...db.bands[0], id: OWLS, name: 'Night Owls', slug: 'night-owls' });
      db.band_members.push({ ...own, id: 'e2e00000-0000-4000-8000-0000000c0187', band_id: OWLS, role: 'member' });
      db.events.push({
        id: OWLS_GIG, band_id: OWLS, title: 'Night Owls at the Bell House', event_type: 'gig', status: 'completed', event_date: '2026-09-12', date: '2026-09-12',
        start_time: '21:00', end_time: null, venue_name: 'The Bell House', venue_city: 'Brooklyn', fee: 1800, price: 1800, currency: 'USD',
        created_by: me, created_at: now, updated_at: now, payment_status: 'paid',
      });
      db.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000e0187', created_at: now, event_id: OWLS_GIG, user_id: me, role: null, fee: 900, status: 'confirmed', responded_at: now });
    });
    await openHub(app);
    await hubRow(app, 'My money').click();
    await app.settle();
    const bands = app.page.getByRole('group', { name: app.t('Band') }).filter({ visible: true }).first();
    await bands.getByRole('button', { name: app.t('All bands') }).click();
    await expect(app.page.getByText('Night Owls at the Bell House').filter({ visible: true }).first()).toBeVisible();
    const lines = app.page.getByTestId('my-money-band-row').filter({ visible: true });
    await expect(lines.filter({ hasText: 'Velvet Static' })).toHaveCount(1);
    await expect(lines.filter({ hasText: 'Night Owls' })).toContainText('$900');
    await app.check('My money, all bands');

    await bands.getByRole('button', { name: 'Night Owls' }).click();
    await expect(app.page.getByText('Night Owls at the Bell House').filter({ visible: true }).first()).toBeVisible();
    // Today's Velvet Static gig stays on the screen beneath; the sheet no longer lists it.
    const sheet = app.page.getByRole('dialog', { name: app.t('My money') }).filter({ visible: true }).last();
    await expect(sheet.getByText('Night Owls at the Bell House').first()).toBeVisible();
    await expect(sheet.getByText('Rooftop Session')).toHaveCount(0);
  });
});
