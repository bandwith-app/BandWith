import { test, expect } from '../fixtures';
import { eventDetail, openEvent, SEED } from '../support/flows';

/** A band leader's two weeks (walk B, Dec 27): what they tripped over, start to end. */
type Row = Record<string, any>;

test.describe('a leader changes one night, reminds the band, confirms a possible gig', () => {
  test('from "Only this date" another time changes that night alone; the series keeps its own (B1)', async ({ app }) => {
    await app.editDb((db) => {
      const ev = (db.events as Row[]).find((e) => e.title === SEED.rehearsalTomorrow)!;
      ev.is_recurring = true;
      ev.recurrence_rule = { frequency: 'weekly', interval: 1 };
    });
    await openEvent(app, SEED.rehearsalTomorrow);
    const dates = app.page.getByTestId('series-upcoming-dates').last();
    await dates.scrollIntoViewIfNeeded();
    await dates.getByRole('button', { name: /^Options for / }).nth(1).click();
    await app.page.getByRole('dialog', { name: app.t('Only this date') }).getByRole('button', { name: app.t('Move this date') }).click();
    const sheet = app.page.getByRole('dialog', { name: app.t('Title, date & times') });
    // It was opened for one date: nothing to choose, and it says so.
    await expect(sheet.getByText(app.t('Only this date leaves the series as a one-off; the other dates stay as they are.'))).toBeVisible();
    await sheet.getByRole('button', { name: app.t('Starts'), exact: true }).click();
    const picker = app.page.getByRole('dialog').last();
    await picker.getByRole('button', { name: /^8:30\sPM$/ }).click();
    await picker.getByRole('button', { name: /^Select/i }).click();
    await app.check('one date, another time');
    await sheet.getByRole('button', { name: app.t('Save'), exact: true }).click();
    await expect(sheet).toBeHidden();
    await app.settle();
    const events = (await app.readDb()).events as Row[];
    const series = events.find((e) => e.title === SEED.rehearsalTomorrow && e.is_recurring)!;
    const one = events.find((e) => e.parent_event_id === series.id)!;
    expect(String(series.start_time).slice(0, 5)).toBe('19:00');
    expect(String(one.start_time).slice(0, 5)).toBe('20:30');
    expect(series.recurrence_rule.skip_dates).toHaveLength(1);
  });

  test('possible gig: remind who is silent; confirmed, "I can\'t" needs a sub and "I\'m free" is still asked (B5)', async ({ app }) => {
    await app.editDb((db) => {
      const gig = (db.events as Row[]).find((e) => e.title === SEED.tentativeGig)!;
      for (const m of db.event_members as Row[]) if (m.event_id === gig.id) m.status = 'pending';
    });
    await openEvent(app, SEED.tentativeGig);
    const page = eventDetail(app);
    const remind = page.getByTestId('remind-waiting').first();
    await remind.scrollIntoViewIfNeeded();
    await expect(remind.getByText(/^No answer from /)).toBeVisible();
    await remind.getByRole('button', { name: app.t('Remind') }).click();
    await expect(remind.getByText(/^Reminded: .+ You can remind them again /)).toBeVisible();
    await expect(remind.getByRole('button', { name: app.t('Remind') })).toHaveCount(0);
    await app.check('possible gig: reminded');

    await page.getByRole('button', { name: app.t('Confirm gig'), exact: true }).first().click();
    await app.settle();
    await expect.poll(async () => {
      const db = await app.readDb();
      const gig = (db.events as Row[]).find((e) => e.title === SEED.tentativeGig)!;
      const said = Object.fromEntries((db.event_hold_answers as Row[]).filter((a) => a.event_id === gig.id).map((a) => [a.user_id, a.answer]));
      const lineup = (db.event_members as Row[]).filter((m) => m.event_id === gig.id);
      return { gig: gig.status, no: lineup.filter((m) => said[m.user_id] === 'busy').map((m) => m.status) };
    }).toEqual({ gig: 'confirmed', no: ['declined'] });
  });
});
