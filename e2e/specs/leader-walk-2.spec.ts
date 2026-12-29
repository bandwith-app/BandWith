import path from 'node:path';
import { test, expect, type App } from '../fixtures';
import { editSheet } from '../support/event';
import { SEED, datesQuestion, eventDetail, eventOption, openEvent } from '../support/flows';
import { openPoll, pollSheet } from '../models/poll.steps.ts';
import { cutText } from '../support/largeText';

/** Two weeks leading the band, walked again (Dec 28): what the second round found. */
type Row = Record<string, any>;

const shot = async (app: App, name: string) => {
  await app.settle();
  await app.page.screenshot({ path: path.join(test.info().project.outputDir, 'shots', `${name}-${test.info().project.name}.png`) });
};
const weekly = (app: App) =>
  app.editDb((db) => {
    const ev = (db.events as Row[]).find((e) => e.title === SEED.rehearsalTomorrow)!;
    Object.assign(ev, { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 }, start_time: '18:30', end_time: '21:30' });
  });

test('@smoke poll dates: both times stay inside their pad, on Home and in the poll (B4)', async ({ app }) => {
  await app.editDb((db) => {
    for (const o of db.rehearsal_poll_options as Row[]) Object.assign(o, { start_time: '18:30', end_time: '21:30' });
  });
  const home = app.page.getByTestId('poll-pads').filter({ visible: true }).first();
  if (await home.isVisible()) {
    await home.scrollIntoViewIfNeeded();
    expect(await cutText(home), 'times over the edge of a pad on Home').toEqual([]);
    await shot(app, 'b4-home');
  }
  await openPoll(app, SEED.poll);
  const sheet = pollSheet(app, SEED.poll);
  const pads = sheet.getByRole('button').filter({ hasText: /9:30 PM|21:30/ });
  if (await pads.count()) {
    for (const pad of await pads.all()) expect(await cutText(pad), 'times over the edge of a pad').toEqual([]);
  }
  await app.check('the poll, two 12-hour times on every date');
  await shot(app, 'b4-poll');
});

test('@smoke a new time in a series: which dates is asked beside Save, in sight (B3)', async ({ app }) => {
  await weekly(app);
  await openEvent(app, SEED.rehearsalTomorrow);
  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await sheet.getByLabel(app.t('Session title')).fill('Weekly rehearsal, horns too');
  for (const name of ['This date', 'All dates']) await expect(sheet.getByRole('radio', { name: app.t(name), exact: true })).toBeInViewport();
  // The field just written stays in sight too, on a phone on its side as well.
  await expect(sheet.getByLabel(app.t('Session title'))).toBeInViewport({ ratio: 0.9 });
  await app.check('which dates, beside Save');
  await shot(app, 'b3-which-dates');
});

test('@smoke the dates of a series: the open one says its whole time (B8), and deleting them all asks once (B7)', async ({ app }) => {
  await weekly(app);
  await openEvent(app, SEED.rehearsalTomorrow);
  const dates = eventDetail(app).getByTestId('series-upcoming-dates').filter({ visible: true }).first();
  await dates.scrollIntoViewIfNeeded();
  const open = dates.locator('[aria-current="date"]');
  await expect(open).toContainText(/9:30|21:30/);
  expect(await cutText(open), 'the open date cut').toEqual([]);
  await shot(app, 'b8-dates');

  await eventOption(app, 'Delete this rehearsal');
  await datesQuestion(app).getByRole('button', { name: app.t('Delete the whole series') }).click();
  const question = app.page.getByRole('dialog', { name: app.t('Delete the whole series?') });
  await expect(question).toBeVisible();
  await expect(question.getByRole('button', { name: app.t('Confirm delete') })).toBeEnabled();
  await app.check('delete the whole series, asked');
  await shot(app, 'b7-question');
  // Nothing goes until it is confirmed.
  await question.getByRole('button', { name: app.t('Keep the series') }).last().click();
  await expect(question).toHaveCount(0);
  expect(((await app.readDb()).events as Row[]).some((e) => e.title === SEED.rehearsalTomorrow)).toBe(true);
  await eventOption(app, 'Delete this rehearsal');
  await datesQuestion(app).getByRole('button', { name: app.t('Delete the whole series') }).click();
  await question.getByRole('button', { name: app.t('Confirm delete') }).click();
  await expect.poll(async () => ((await app.readDb()).events as Row[]).some((e) => e.title === SEED.rehearsalTomorrow), { timeout: 20_000 }).toBe(false);
});

test('@smoke a sub asked for a gig: Home says who is waited for (B6)', async ({ app }) => {
  let sub = '';
  await app.editDb((db, { me }) => {
    const d = db as Record<string, Row[]>;
    const gig = d.events.find((e) => e.title === SEED.wedding)!;
    const out = d.event_members.find((m) => m.event_id === gig.id && m.user_id !== me)!;
    out.status = 'declined';
    const luca = d.band_deputies[0];
    sub = String(luca.name).split(' ')[0];
    d.deputy_requests = d.deputy_requests.filter((r) => r.event_id !== gig.id);
    d.deputy_requests.push({
      id: 'e2e00000-0000-4000-8000-0000000f0222', band_id: gig.band_id, event_id: gig.id, deputy_id: luca.id, deputy_name: luca.name, replaces_user_id: out.user_id,
      role: luca.role ?? null, status: 'pending', token: 'e2e-walk-2', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), responded_at: null, closed_reason: null,
    });
  });
  const list = app.page.getByTestId('your-turn').filter({ visible: true }).first();
  const more = list.getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
  if (await more.isVisible()) await more.click();
  const row = list.locator('[data-turn="out"]').filter({ hasText: SEED.wedding });
  await expect(row).toContainText(app.t('Asked {name}, no answer yet', { name: sub }));
  await row.scrollIntoViewIfNeeded();
  await app.check('Home, a sub asked');
  await shot(app, 'b6-home');
});

test('@smoke a rehearsal opened from its gig: Back is the gig again (third walk Q6)', async ({ app }) => {
  await app.editDb((db) => {
    const evs = db.events as Record<string, any>[];
    evs.find((e) => e.title === SEED.rehearsalTomorrow)!.linked_gig_id = evs.find((e) => e.title === 'Hudson Valley Wedding')!.id;
  });
  await openEvent(app, 'Hudson Valley Wedding');
  await eventDetail(app).getByRole('button', { name: /Nov 17/ }).first().click();
  await app.settle();
  await expect(eventDetail(app).getByText(SEED.rehearsalTomorrow).first()).toBeVisible();
  await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
  await app.settle();
  await expect(eventDetail(app).getByText(app.t('Rehearsals for this gig')).first()).toBeAttached();
});
