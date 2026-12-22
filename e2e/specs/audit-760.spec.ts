import { test, expect, type App } from '../fixtures';
import { lockInTopPick, toPollCards, actionItem } from '../models/poll.steps.ts';
import { EVENT_IDS, editSheet, saveSheet } from '../support/event';
import { eventDetail, eventOption, openEvent, openEventOptions, SEED } from '../support/flows';

/**
 * Audit of #760. A cancelled gig moved to another day tells nobody until it is
 * put back, then asks everyone again; a poll for a rehearsal that repeats says
 * so, and a vote is not a yes for every week. Each saves its screens in
 * e2e/.results/shots/760-<step>-<profile>.png.
 */
async function shot(app: App, name: string) {
  await app.settle();
  await app.page.screenshot({ path: `e2e/.results/shots/760-${name}-${test.info().project.name}.png` });
}

const answers = async (app: App, eventId: string) => {
  const db = await app.readDb();
  const me = db.profiles.find((p) => /^Leo/.test(String(p.full_name)))?.id;
  return db.event_members.filter((m) => m.event_id === eventId && m.user_id !== me).map((m) => String(m.status));
};
const statusOf = async (app: App, id: string) => (await app.readDb()).events.find((e) => e.id === id)?.status;

test('760-M1 a cancelled gig moved, then put back: everyone is asked again @smoke', async ({ app }) => {
  const before = await answers(app, EVENT_IDS.wedding);
  expect(before).toContain('confirmed');
  await openEvent(app, SEED.wedding);
  await (await openEventOptions(app)).locator('[data-action="cancel"]').click();
  await expect.poll(() => statusOf(app, EVENT_IDS.wedding)).toBe('cancelled');

  await eventOption(app, 'Edit title, date & times');
  const sheet = editSheet(app, 'Title, date & times');
  await expect(sheet).toBeVisible();
  await app.settle();
  await sheet.locator('#ovw-date').click();
  await app.settle();
  await app.page.getByRole('button', { name: app.t('Tomorrow'), exact: true }).filter({ visible: true }).last().click();
  await app.page.getByRole('button', { name: new RegExp(`^${app.t('Select {date}', { date: '' }).trim()}`) }).filter({ visible: true }).last().click();
  await app.settle();
  const note = sheet.getByRole('note');
  await expect(note).toHaveText(app.t('The gig is cancelled, so nobody is told now. When you put it back, everyone is asked again for the new date.'));
  await note.scrollIntoViewIfNeeded();
  await app.check('the sheet says when the lineup is asked');
  await shot(app, 'moved-while-off');
  await saveSheet(app, sheet);
  expect(await answers(app, EVENT_IDS.wedding)).toEqual(before);

  await eventDetail(app).getByRole('button', { name: app.t('Put the gig back'), exact: true }).first().click();
  await expect.poll(() => statusOf(app, EVENT_IDS.wedding)).toBe('confirmed');
  const after = await answers(app, EVENT_IDS.wedding);
  expect(after).not.toContain('confirmed');
  expect(after.filter((s) => s === 'declined')).toHaveLength(before.filter((s) => s === 'declined').length);
  await shot(app, 'back-on');
});

test('760-M2 a poll for a rehearsal that repeats says so; who voted is asked for the series @smoke', async ({ app }) => {
  await app.editDb((db) => {
    const p = db.rehearsal_polls.find((x) => x.title === SEED.poll)!;
    p.carry = { recurrence: 'weekly', seriesEnd: { mode: 'on', until: '2027-03-16' } };
    const other = db.rehearsal_poll_votes.find((v) => v.poll_id === p.id);
    expect(other).toBeTruthy();
  });
  const line = app.page.getByText(new RegExp(`^${app.t('Repeats {every} until {date}', { every: app.t('every week'), date: '' }).trim()}`)).filter({ visible: true }).first();
  await toPollCards(app);
  const vote = app.page.getByRole('button', { name: app.t('Vote now'), exact: true }).filter({ visible: true }).first();
  if (await vote.isVisible().catch(() => false)) {
    await line.scrollIntoViewIfNeeded();
    await expect(line).toBeVisible();
    await app.check('the poll card says it repeats');
    await shot(app, 'poll-card');
    await vote.click();
  } else {
    // Duo Laptop: the Band desk's row opens "Find a date".
    await actionItem(app, SEED.poll).click();
  }
  await app.settle();
  await expect(line).toBeVisible();
  await app.check('the vote sheet says it repeats');
  await shot(app, 'vote-sheet');
  await app.page.goBack().catch(() => {});
  await app.open();

  await lockInTopPick(app, SEED.poll);
  await expect.poll(async () => (await app.readDb()).rehearsal_polls.find((p) => p.title === SEED.poll)?.status).toBe('confirmed');
  const db = await app.readDb();
  const poll = db.rehearsal_polls.find((p) => p.title === SEED.poll)!;
  await expect.poll(async () => (await app.readDb()).notifications.some((n) => n.type === 'rehearsal_poll_finalized')).toBe(true);
  expect(new Set(await answers(app, String(poll.confirmed_event_id)))).toEqual(new Set(['pending']));
  const told = (await app.readDb()).notifications.filter((n) => n.type === 'rehearsal_poll_finalized');
  for (const n of told) expect(String(n.body)).toMatch(/ Repeats every week until Tue, Mar 16\. Can you make it\?$/);
});
