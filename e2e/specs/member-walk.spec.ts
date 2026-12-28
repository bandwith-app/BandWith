import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { SEED, eventDetail, openMonth, systemBack } from '../support/flows';

/** Whole weeks of a band member (walk C, Dec 27): what they tripped over, start to end. */
type Row = Record<string, any>;
const OWLS = 'e2e00000-0000-4000-8000-0000000c0354';
const OWLS_GIG = 'e2e00000-0000-4000-8000-0000000d0354';

const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: path.join(test.info().project.outputDir, 'shots', `${name}-${test.info().project.name}.png`) });
};
/** A second band I play in, with a gig I said yes to. */
const nightOwls = (app: App, date: string, start: string) =>
  app.editDb((db, { me }) => {
    const d = db as Record<string, Row[]>;
    d.bands.push({ ...d.bands[0], id: OWLS, name: 'Night Owls', slug: 'night-owls' });
    d.band_members.push({ ...d.band_members.find((m) => m.user_id === me)!, id: 'e2e00000-0000-4000-8000-0000000c1354', band_id: OWLS, role: 'member' });
    const gig = d.events.find((e) => e.title === SEED.wedding)!;
    d.events.push({ ...gig, id: OWLS_GIG, band_id: OWLS, quote_id: null, setlist_id: null, title: 'Holiday Loft Party', status: 'confirmed', event_date: date, load_in_time: null, soundcheck_time: null, start_time: start, end_time: null, fee: 4321, venue_name: 'Dock Street Hall', venue_city: 'Brooklyn', created_by: 'someone' });
    d.event_members.push({ id: 'e2e00000-0000-4000-8000-0000000e0354', created_at: new Date().toISOString(), event_id: OWLS_GIG, user_id: me, role: null, fee: 0, status: 'confirmed' });
  });
const mine = async (app: App, id: string) => ((await app.readDb()).event_members as Row[]).find((m) => m.event_id === id && m.user_id === '10000001-0000-4000-8000-000000000001')!;

test.describe('a member with two bands', () => {
  test.use({ role: 'member' });

  test('tonight with the other band comes first on Home, with its name, and Back returns here (C3)', async ({ app }) => {
    await nightOwls(app, '2026-11-16', '15:00');
    const next = app.page.getByTestId('next-up').filter({ visible: true }).first();
    await expect(next).toHaveAttribute('aria-label', /Holiday Loft Party/);
    await expect(next.getByText('Night Owls')).toBeVisible();
    // Tonight with this band is still there, in Coming up.
    await expect(app.page.locator('[data-coming-up-row]').filter({ hasText: SEED.gigToday }).filter({ visible: true }).first()).toBeVisible();
    // The other band's price is not mine to read.
    await expect(app.page.getByText(/4,?321/)).toHaveCount(0);
    await app.check('home, the other band tonight');
    await shot(app, 'c3-home');
    await next.getByRole('button', { name: app.t('Open'), exact: true }).click();
    await expect(eventDetail(app).getByText('Holiday Loft Party').first()).toBeVisible();
    await systemBack(app);
    await expect(app.page.getByTestId('next-up').filter({ visible: true }).first()).toHaveAttribute('aria-label', /Holiday Loft Party/);
  });

  test('busy on a day with two dates said yes to: asked one by one, and a reason goes with the no (C2, C8)', async ({ app }) => {
    await app.editDb((db, { me }) => {
      const wedding = (db.events as Row[]).find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members as Row[]) if (m.event_id === wedding.id && m.user_id === me) m.status = 'confirmed';
    });
    await nightOwls(app, '2026-11-21', '14:00');
    await app.tab('Calendar');
    await openMonth(app);
    const day = app.page.getByRole('button', { name: /^Saturday, November 21,/ }).filter({ visible: true }).first();
    await day.scrollIntoViewIfNeeded();
    await day.click();
    await app.button("I can't make this day").filter({ visible: true }).first().click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Drop out too?') });
    await expect(sheet.getByText('Holiday Loft Party')).toBeVisible();
    await expect(sheet.getByText(/Night Owls/)).toBeVisible();
    await expect(sheet.getByText(SEED.wedding)).toBeVisible();
    await app.check('drop out too?');
    await shot(app, 'c2-sheet');
    await sheet.getByRole('button', { name: `${app.t('Drop out')}: Holiday Loft Party` }).click();
    // The no is a date I can't make at once: the day under the sheet doesn't show it twice.
    await expect(app.page.getByTestId('day-picker').filter({ visible: true }).first().getByText('Holiday Loft Party', { exact: true })).toHaveCount(1);
    await shot(app, 'c2-dropped');
    await sheet.getByRole('button', { name: app.t('Add a note'), exact: true }).first().click();
    const note = app.page.getByRole('dialog').filter({ has: app.page.getByRole('textbox') }).last();
    await note.getByRole('textbox').fill('Away that weekend, sorry');
    await app.check('the note, above the sheet');
    await shot(app, 'c8-note');
    await note.getByRole('button', { name: app.t('Send RSVP'), exact: true }).click();
    await expect(note).toBeHidden();
    await sheet.getByRole('button', { name: app.t('Done'), exact: true }).click();
    await shot(app, 'c2-day');
    await expect.poll(async () => (await mine(app, OWLS_GIG)).status, { timeout: 20_000 }).toBe('declined');
    const wedding = ((await app.readDb()).events as Row[]).find((e) => e.title === SEED.wedding)!;
    expect((await mine(app, wedding.id)).status).toBe('confirmed');
  });

  test('Away from the + menu: the days are marked, and one of them can be freed again (C7)', async ({ app }) => {
    await app.page.getByRole('button', { name: app.t('Create'), exact: true }).filter({ visible: true }).first().click();
    await shot(app, 'c7-create');
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Away')}`) }).filter({ visible: true }).first().click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Away'), exact: true });
    await expect(sheet).toBeVisible();
    await app.check('away');
    await shot(app, 'c7-away');
    const pick = async (label: string, d: number) => {
      await sheet.getByLabel(app.t(label), { exact: true }).click();
      const cal = app.page.getByRole('dialog').last();
      await cal.getByRole('button', { name: new RegExp(`November ${d}\\b`) }).first().click();
    };
    await pick('First day', 24);
    await pick('Last day', 27);
    await shot(app, 'c7-picked');
    await sheet.getByRole('button', { name: app.t('Mark as away'), exact: true }).click();
    await shot(app, 'c7-asked');
    // One of them had a rehearsal said yes to: left as it is, and the toast says what was done.
    await app.page.getByRole('dialog', { name: app.t('Drop out too?') }).getByRole('button', { name: app.t('Done'), exact: true }).click();
    await shot(app, 'c7-after');
    const days = async () => ((await app.readDb()).member_busy_days as Row[]).filter((b) => b.user_id === '10000001-0000-4000-8000-000000000001').map((b) => b.day).sort();
    await expect.poll(days).toEqual(['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']);
  });

  test('a gig goes straight to the calendar of choice (C11)', async ({ app }) => {
    const next = app.page.getByTestId('next-up').filter({ visible: true }).first();
    await next.getByRole('button', { name: app.t('Open'), exact: true }).click();
    await eventDetail(app).getByRole('button', { name: app.t('Options'), exact: true }).first().click();
    await expect(app.page.getByRole('button', { name: app.t("Add to this device's calendar"), exact: true })).toBeVisible();
    await expect(app.page.getByRole('button', { name: app.t('Add to Google Calendar'), exact: true })).toBeVisible();
    await shot(app, 'c11-options');
  });
});
