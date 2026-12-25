import { test, expect, type App } from '../fixtures';
import { escapeRe, eventDetail, openCreate, openEvent, openResidency } from '../support/flows';

/**
 * Residencies (250): every night is a real gig linked to a series. The
 * calendar list shows one card (the next night) with a strip into the
 * residency's page, which lists every night with its month total. On every
 * device profile (Duo postures included), as the layer must fit each of them.
 * RES_SHOTS=<folder> saves a screenshot of each step.
 */

const NIGHTS = 6;

/** The next NIGHTS Fridays and Saturdays from tomorrow, as YYYY-MM-DD. */
function nextFriSat(): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  while (out.length < NIGHTS) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() === 5 || d.getDay() === 6) {
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
  }
  return out;
}

async function seedResidency(app: App) {
  const dates = nextFriSat();
  await app.editDb((db, { me }) => {
    const band = db.band_members.find((m) => m.user_id === me && m.role === 'admin')!.band_id as string;
    const lineup = db.band_members.filter((m) => m.band_id === band && m.is_active !== false).slice(0, 3);
    const now = new Date().toISOString();
    const sid = 'e2e00000-0000-4000-8000-0000000a0250';
    db.gig_series = db.gig_series ?? [];
    db.gig_series_members = db.gig_series_members ?? [];
    db.gig_series.push({
      id: sid, band_id: band, title: 'Blue Note', venue_name: 'Blue Note', venue_address: '131 W 3rd St', venue_city: 'New York',
      weekdays: [5, 6], start_time: '21:00', end_time: '23:30', start_date: dates[0], end_date: dates[dates.length - 1],
      night_fee: 800, currency: 'USD', notes: null, status: 'active', created_by: me, created_at: now, updated_at: now,
    });
    lineup.forEach((m, i) =>
      db.gig_series_members.push({ series_id: sid, user_id: m.user_id, role: null, fee: 200, created_at: new Date(Date.now() + i).toISOString() }),
    );
    dates.forEach((d, n) => {
      const id = `e2e00000-0000-4000-8000-0000000b02${String(n).padStart(2, '0')}`;
      db.events.push({
        id, band_id: band, title: 'Blue Note', event_type: 'gig', status: 'confirmed', event_date: d, date: d,
        start_time: '21:00', end_time: '23:30', venue: 'Blue Note', venue_name: 'Blue Note', venue_address: '131 W 3rd St',
        venue_city: 'New York', fee: 800, price: 0, currency: 'USD', notes: null, series_id: sid, created_by: me,
        created_at: now, updated_at: now, payment_status: 'pending',
      });
      lineup.forEach((m, i) =>
        db.event_members.push({
          id: `e2e00000-0000-4000-8000-0000000c${String(n).padStart(2, '0')}${String(i).padStart(2, '0')}`, created_at: now, event_id: id,
          user_id: m.user_id, role: null, fee: 200, status: 'confirmed', responded_at: now,
        }),
      );
    });
  });
}

test('residency: one card in the calendar, its page with every night @smoke', async ({ app }, info) => {
  const shot = async (step: string) => {
    if (process.env.RES_SHOTS) await app.page.screenshot({ path: `${process.env.RES_SHOTS}/${info.project.name}-${step}.png` });
  };
  await seedResidency(app);

  await app.tab('Calendar');
  await app.settle();
  if (info.project.name === 'duo-laptop') {
    // Laptop pose shows the Planner (month grid + one day's agenda), the
    // Upcoming list lies under it: the residency opens from any of its nights.
    await openEvent(app, 'Blue Note');
    await shot('1-night');
    await eventDetail(app).getByTestId('event-residency-row').click();
  } else {
    // One card per residency (SeriesCard): its days, the next night big, the
    // two after it; the later nights are folded into it.
    const card = app.page.getByTestId('series-card').filter({ visible: true, hasText: 'Blue Note' });
    await expect(card).toHaveCount(1);
    await card.scrollIntoViewIfNeeded();
    await expect(app.page.locator('[data-residency-mark]').filter({ visible: true })).toHaveCount(0);
    await app.check('calendar with a residency');
    await shot('1-calendar');
    await card.click();
  }
  const page = app.page.getByTestId('residency-screen');
  await expect(page).toBeVisible();
  await expect(page.getByTestId('residency-night')).toHaveCount(NIGHTS);
  await app.settle();
  await app.check('residency page');
  await shot('2-page');

  await page.getByRole('button', { name: app.t('Edit all upcoming nights') }).click();
  await app.settle();
  await app.check('edit all upcoming nights');
  await shot('3-edit');
  // Every field of the sheet reads on its background (12-15: the start time and
  // the members not playing were black on the black sheet).
  const sheet = app.page.getByRole('dialog').filter({ visible: true }).last();
  for (const el of [sheet.locator('#residency-edit-start'), sheet.getByRole('button', { name: /Lena|Sam/ }).first(), sheet.getByLabel(/Fee per night for/).first()]) {
    const ratio = await el.evaluate((node) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 4).map(Number);
      const bgOf = (n: Element | null): number[] => {
        for (let e = n; e; e = e.parentElement) {
          const c = rgb(getComputedStyle(e).backgroundColor);
          if (c.length === 3 || (c[3] ?? 1) > 0.5) return c.slice(0, 3);
        }
        return [255, 255, 255];
      };
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [hi, lo] = [lum(rgb(getComputedStyle(node).color).slice(0, 3)), lum(bgOf(node))].sort((a, b) => b - a);
      return (hi + 0.05) / (lo + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
});

test('residency: the night its page was opened from, tapped in the list, comes back in front', async ({ app }, info) => {
  await seedResidency(app);
  if (info.project.name === 'duo-laptop') {
    await openEvent(app, 'Blue Note');
    await eventDetail(app).getByTestId('event-residency-row').click();
  } else {
    await app.tab('Calendar');
    await app.settle();
    await app.page.getByTestId('series-card').filter({ visible: true, hasText: 'Blue Note' }).click();
  }
  const residency = app.page.getByTestId('residency-screen').filter({ visible: true });
  const secondNight = residency.getByTestId('residency-night').nth(1).getByRole('button').first();
  // On a tablet the gig's page has tabs, and the row is under Setlist.
  const residencyRow = async () => {
    const tab = eventDetail(app).getByRole('tab', { name: new RegExp(`^${app.t('Setlist')}$`, 'i') });
    const row = eventDetail(app).getByTestId('event-residency-row');
    // The gig's page may still be opening: asked too early, there is no tab yet.
    await expect(tab.or(row).filter({ visible: true }).first()).toBeVisible();
    if (await tab.isVisible()) await tab.click();
    return row;
  };
  await app.settle();
  await secondNight.click();
  await app.settle();
  await (await residencyRow()).click();
  await expect(residency).toBeVisible();
  await app.settle();
  await secondNight.click();
  await app.settle();
  // Its own row takes a tap again: the page over it is gone.
  await (await residencyRow()).click({ trial: true });
  await expect(eventDetail(app)).toBeVisible();
});

test('residency: created from the gig wizard, every night in one tap @smoke', async ({ app }, info) => {
  const shot = async (step: string) => {
    if (process.env.RES_SHOTS) await app.page.screenshot({ path: `${process.env.RES_SHOTS}/${info.project.name}-create-${step}.png` });
  };
  await openCreate(app, 'New gig');
  const entry = app.page.getByTestId('residency-entry').filter({ visible: true }).first();
  // Off until asked: a row on a phone's one page, a switch in the tablet's composer.
  await expect(entry).toContainText(new RegExp(escapeRe(app.t('One night')), 'i'));
  await shot('0-switch');
  await openResidency(app);
  await app.settle();
  const layer = app.page.getByTestId('residency-layer');
  await expect(layer).toBeVisible();

  await layer.locator('#residency-venue').fill('Blue Note');
  // The venue search suggests places: pick one, as a user would.
  await app.page.getByRole('option', { name: /Blue Note Studios/i }).or(app.page.getByRole('button', { name: /Blue Note Studios/i })).first().click();
  await app.settle();
  const days = layer.getByRole('group', { name: app.t('Days of the week') });
  await days.getByRole('button').nth(4).click(); // Fri (Monday first)
  await days.getByRole('button').nth(5).click(); // Sat
  await layer.getByRole('radio', { name: app.t('A number of nights') }).click();
  await layer.getByPlaceholder(app.t('e.g. 12')).fill('6');
  await expect(layer.getByTestId('residency-summary')).toContainText('Blue Note');
  await app.check('residency form');
  await shot('1-form');

  await layer.getByRole('button', { name: app.t('Create {n} nights', { n: 6 }) }).click();
  await expect(layer).toBeHidden();
  await app.settle();
  const db = await app.readDb();
  const series = (db.gig_series ?? []).filter((x) => String(x.venue_name).startsWith('Blue Note'));
  expect(series).toHaveLength(1);
  expect(db.events.filter((e) => e.series_id === series[0].id)).toHaveLength(6);
});
