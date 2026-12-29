import { test, expect } from '../fixtures';
import { eventDetail, openCreate, openEvent, openResidency, SEED } from '../support/flows';
import { editSheet, openEditor } from '../support/event';
import { isLaptop } from '../support/live';

/** The seventh walk of 2.0 (Dec 2026): five things on the gig's page, Home, Calendar and New gig. */

test.describe('a gig that runs past its written end', () => {
  // 12:50 AM, twenty minutes after the written end of the night before.
  test.use({ clock: '2026-11-17T00:50:00+01:00' });

  test('@smoke stays on Home with Live, and in the Calendar', async ({ app }) => {
    await app.editDb((db) => {
      Object.assign(db.events.find((e) => e.title === SEED.gigToday)!, { start_time: '20:30:00', end_time: '00:30:00' });
    });
    await app.tab('Home');
    const next = app.page.getByTestId('next-up').filter({ visible: true }).first();
    await expect(next).toContainText(SEED.gigToday, { ignoreCase: true });
    // Laptop pose: the card is on the upper half, Live on the Band desk under the hinge, as on any gig day.
    const by = isLaptop() ? app.page.getByRole('region', { name: app.t('Band desk') }) : next;
    await expect(by.getByRole('button', { name: app.t('Live'), exact: true })).toBeVisible();
    await app.check('Home while the night runs late');
    await app.tab('Calendar');
    await expect(app.page.getByText(SEED.gigToday).filter({ visible: true }).first()).toBeVisible();
  });
});

test('another venue typed over keeps no old address, and one tap puts it back', async ({ app }) => {
  // Places found, always the same: the list is open when "Keep" is tapped, as on a phone with no Escape.
  await app.page.route(/photon\.komoot\.io/, (route) =>
    route.fulfill({
      json: { features: ['212', '214', '216'].map((n) => ({ properties: { name: 'Riverstone Hall', street: 'Water St', housenumber: n, city: 'Brooklyn', country: 'United States' } })) },
    }),
  );
  await openEvent(app, SEED.gigToday);
  await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit venue') }), 'Venue & location');
  const sheet = editSheet(app, 'Venue & location');
  await sheet.getByLabel(app.t('Address'), { exact: true }).fill('14 Orchard Rd');
  await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
  await expect(sheet).toBeHidden();
  await openEditor(app, eventDetail(app).getByRole('button', { name: app.t('Edit venue') }), 'Venue & location');
  await sheet.locator('#ovw-venue').fill('Riverstone Hall');
  await expect(sheet.getByLabel(app.t('Address'), { exact: true })).toHaveValue('');
  const keep = sheet.getByRole('button', { name: app.t('Keep {address}', { address: '14 Orchard Rd' }), exact: true });
  await expect(sheet.getByRole('listbox')).toBeVisible();
  await keep.click();
  // The places found go with it: nothing left over the fields under it.
  await expect(sheet.getByRole('listbox')).toHaveCount(0);
  await expect(sheet.getByLabel(app.t('Address'), { exact: true })).toHaveValue('14 Orchard Rd');
});

test('Repeats every week opens with the venue already typed', async ({ app }) => {
  await openCreate(app, 'New gig');
  await app.page.getByPlaceholder(app.t('Venue or address')).filter({ visible: true }).first().fill('Riverstone Hall');
  // The places found stay open over the rows: Escape closes them.
  await app.page.keyboard.press('Escape');
  await openResidency(app);
  await expect(app.page.getByTestId('residency-layer').locator('#residency-venue')).toHaveValue('Riverstone Hall');
});

test.describe('who plays', () => {
  test.use({ role: 'member' });

  test('the page says what changed for the band', async ({ app }) => {
    await app.editDb((db) => {
      db.events.find((e) => e.title === SEED.wedding)!.dress_code = 'All black';
    });
    await openEvent(app, SEED.wedding);
    await expect(eventDetail(app).getByTestId('gig-for-you')).toBeVisible();
    await app.editDb((db) => {
      db.events.find((e) => e.title === SEED.wedding)!.dress_code = 'Suits';
    });
    await openEvent(app, SEED.wedding);
    const changed = eventDetail(app).getByTestId('gig-changed');
    await expect(changed).toContainText(app.t('Dress code'));
    await expect(changed).toContainText(app.t('Suits'));
    await app.check('what changed for the band');
  });

  test('on its day, no "Tonight" with nothing under it', async ({ app }) => {
    await app.editDb((db) => {
      const gig = db.events.find((e) => e.title === SEED.gigToday)!;
      Object.assign(gig, { set_count: null, performance_minutes: null, dress_code: null, meal_included: null, meal_time: null, meal_place: null, on_site: null });
    });
    await openEvent(app, SEED.gigToday);
    const mine = eventDetail(app).getByTestId('gig-for-you');
    await expect(mine).toBeVisible();
    // With gear to bring the heading stays, over its tile.
    if ((await mine.getByTestId('detail-tiles').locator(':scope > *').count()) === 0) {
      await expect(mine.getByRole('heading', { name: app.t('Tonight'), exact: true })).toBeHidden();
    }
  });
});
