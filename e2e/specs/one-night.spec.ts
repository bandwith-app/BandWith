import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { SEED, eventDetail, openEvent, openEventOptions } from '../support/flows';

/** "I can't" on one date of a repeating rehearsal (355, second walk C1): in for the others, on every screen. */
type Row = Record<string, any>;
const ME = '10000001-0000-4000-8000-000000000001';
const NIGHT = '2026-11-17';

const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: path.join(test.info().project.outputDir, 'shots', `${name}-${test.info().project.name}.png`) });
};
const weekly = (app: App, over: (db: Record<string, Row[]>, rehearsal: Row) => void = () => {}) =>
  app.editDb((db) => {
    const d = db as Record<string, Row[]>;
    const ev = d.events.find((e) => e.title === SEED.rehearsalTomorrow)!;
    ev.is_recurring = true;
    ev.recurrence_rule = { frequency: 'weekly', interval: 1 };
    over(d, ev);
  });
const nights = async (app: App) => (((await app.readDb()).event_night_answers ?? []) as Row[]).filter((r) => r.user_id === ME).map((r) => [r.night, r.answer]);

test.describe('a member who can’t make one Tuesday', () => {
  test.use({ role: 'member' });

  test('drops out of that date only: asked once, back by a tap, and Home shows the next one', async ({ app }) => {
    test.slow(); // a whole road, two answers and four screens: 50 to 60 s on a busy runner
    await weekly(app);
    await openEvent(app, SEED.rehearsalTomorrow);
    const page = eventDetail(app);
    const drop = async () => {
      await (await openEventOptions(app)).getByRole('button', { name: app.t('Drop out of this rehearsal') }).click();
      return app.page.getByRole('dialog', { name: app.t('Which dates can’t you make?') });
    };
    const ask = await drop();
    await expect(ask.getByRole('button', { name: app.t('All dates') })).toBeVisible();
    await app.check('which dates?');
    await shot(app, '1-which-dates');
    await ask.getByRole('button', { name: /17/ }).click();

    // The page stays, says it, and has the way back; who comes that night is one less.
    const mine = page.getByTestId('rsvp-answer').filter({ visible: true }).first();
    await expect(mine).toContainText(/17/);
    await app.check('can’t make this date');
    await shot(app, '2-page');
    await page.getByRole('button', { name: app.t('I can make it'), exact: true }).filter({ visible: true }).first().click();
    await expect(page.getByRole('button', { name: app.t('I can make it'), exact: true }).filter({ visible: true })).toHaveCount(0);

    await (await drop()).getByRole('button', { name: /17/ }).click();
    await expect.poll(() => nights(app), { timeout: 20_000 }).toEqual([[NIGHT, 'declined']]);
    // Still in for all the others.
    const db = await app.readDb() as Record<string, Row[]>;
    const rehearsal = db.events.find((e) => e.title === SEED.rehearsalTomorrow)!;
    expect(db.event_members.find((m) => m.user_id === ME && m.event_id === rehearsal.id)?.status).toBe('confirmed');

    await app.page.reload();
    await app.settle();
    await app.tab('Calendar');
    await app.settle();
    await shot(app, '3-calendar');
    await app.tab('Home');
    await app.settle();
    await shot(app, '4-home');
  });
});

test('the leader sees who can’t make it on that date, and in for the others', async ({ app }) => {
  await weekly(app, (db, ev) => {
    const other = db.event_members.find((m) => m.event_id === ev.id && m.user_id !== ME)!;
    db.event_night_answers = [{ event_id: ev.id, user_id: other.user_id, night: NIGHT, answer: 'declined', start_time: '19:00', said_at: new Date().toISOString(), answered_at: new Date().toISOString() }];
  });
  await openEvent(app, SEED.rehearsalTomorrow);
  const page = eventDetail(app);
  const said = page.getByText(app.t("Can't on {date}", { date: 'Nov 17' })).filter({ visible: true }).first();
  await said.scrollIntoViewIfNeeded();
  await expect(said).toBeVisible();
  await app.check('lineup, one can’t on this date');
  await shot(app, '5-leader');
});
