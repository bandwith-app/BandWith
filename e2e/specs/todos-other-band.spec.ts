import { test, expect, DB_KEY, type App } from '../fixtures';
import { readFaultsFromStart } from '../support/b2';
import { EVENT_IDS } from '../support/event';
import type { Db } from '../support/plans';
import { SEED } from '../support/flows';
import { NOTICE_ID, noticeRead, seedNotice, tapInbox, tapPush, type Notice } from '../support/spot';

/**
 * To-dos given on several gigs at once (308): one notice, with no gig of its own, that opens
 * Home. Home shows the band on screen, so with two bands it must be that band's Home: the
 * switch is asked for, as on every other band screen, then the to-dos announced are there.
 */
const OTHER = 'e2e00000-0000-4000-8000-0000000b5c00';
const BAND = 'Hudson Horns';
const TODOS = ['Bring the spare snare', 'Print the horn charts'];
const ids = TODOS.map((_, i) => `e2e00000-0000-4000-8000-0000000b5c1${i}`);
const NOTICE: Notice = { type: 'task_assigned', title: '2 to-dos for you', data: { kind: 'task', task_id: ids[0], task_ids: ids, count: 2, band_id: OTHER } };

/** A second band with two gigs, and a to-do for me on each. */
const secondBand = (db: Db, me: string) => {
  db.bands.push({ id: OTHER, name: BAND, created_by: me, created_at: '2026-01-10T12:00:00.000Z' });
  db.band_members.push({ id: 'e2e00000-0000-4000-8000-0000000b5c01', band_id: OTHER, user_id: me, role: 'admin', is_active: true });
  const at = new Date(Date.now() - 3_600_000).toISOString();
  [EVENT_IDS.wedding, EVENT_IDS.rooftop].forEach((event, i) => {
    db.events.find((e) => e.id === event)!.band_id = OTHER;
    db.rehearsal_tasks.push({
      id: ids[i], event_id: event, title: TODOS[i], description: null, task_type: 'prepare', assigned_to: me, assignee_ids: [me], required: false,
      status: 'pending', is_completed: false, due_date: null, created_by: me, created_at: at, updated_at: at,
    });
  });
};

const question = (app: App) => app.page.getByRole('dialog').filter({ hasText: app.t('This is from {band}', { band: BAND }) });
const answer = async (app: App, name: string) => {
  await expect(question(app)).toBeVisible({ timeout: 15_000 });
  await expect(question(app)).toContainText(app.t('To open it, switch to {band} first.', { band: BAND }));
  // The other band's to-dos can't be looked at from this one.
  await expect(question(app).getByRole('button', { name: app.t('Just view'), exact: true })).toHaveCount(0);
  expect(await noticeRead(app), 'unread while it asks').toBe(false);
  await question(app).getByRole('button', { name, exact: true }).click();
};
/** Home of the other band, with both to-dos in "Your turn". */
const onItsHome = async (app: App) => {
  // Duo Laptop pose: the Band desk's list, after Home's own.
  const list = app.page.getByTestId('your-turn').filter({ visible: true }).last();
  for (const [title, gig] of [[TODOS[0], SEED.wedding], [TODOS[1], SEED.gigToday]])
    await expect(list.getByRole('listitem').filter({ hasText: title })).toContainText(gig, { timeout: 15_000 });
  await expect.poll(() => noticeRead(app)).toBe(true);
};

for (const [from, tap] of [['the push', tapPush], ['the Inbox', tapInbox]] as const)
  test(`@smoke to-dos of another band, from ${from}: asked first, then they are on Home`, async ({ app }) => {
    await app.editDb((db, { me }) => secondBand(db, me));
    await seedNotice(app, NOTICE);
    // Not on Home: the tap brings it in front. (The bell is on Home, and the Inbox opens over it.)
    if (tap === tapPush) await app.tab('Calendar');
    await tap(app, NOTICE);
    await answer(app, app.t('Switch to {band}', { band: BAND }));
    await onItsHome(app);
    await app.check('the other band’s Home');
  });

test('@smoke to-dos of another band, Cancel: nothing moves and the notice stays unread', async ({ app }) => {
  await app.editDb((db, { me }) => secondBand(db, me));
  await seedNotice(app, NOTICE);
  await app.tab('Calendar');
  await tapPush(app, NOTICE);
  await answer(app, app.t('Cancel'));
  await expect(question(app)).toHaveCount(0);
  await app.settle();
  expect(await noticeRead(app)).toBe(false);
  await app.tab('Home');
  // Still the band of before: its own to-do is there, the other's are not.
  const list = app.page.getByTestId('your-turn').filter({ visible: true }).last();
  const more = list.getByRole('button', { name: new RegExp(`^${app.t('{count} more', { count: '\\d+' })}$`) });
  await expect.poll(async () => {
    if (await more.isVisible()) await more.click();
    return list.getByRole('listitem').filter({ hasText: 'Bring the new in-ear mixer' }).count();
  }, { timeout: 15_000 }).toBe(1);
  for (const title of TODOS) await expect(app.page.getByText(title)).toHaveCount(0);
});

test('@smoke to-dos of a band just joined, from a push that starts the app: it waits for the band', async ({ app }) => {
  // The bands kept on this device don't have the new one yet, and the list is slow to come.
  await seedNotice(app, NOTICE);
  await readFaultsFromStart(app, { band_members: 'slow' });
  // The phone hands the tap over as soon as the app listens for it.
  await app.page.addInitScript((detail) => {
    const add = window.addEventListener;
    let sent = false;
    window.addEventListener = function (this: Window, ...args: unknown[]) {
      (add as (...a: unknown[]) => void).apply(this, args);
      if (args[0] !== 'push-navigate' || sent) return;
      sent = true;
      setTimeout(() => window.dispatchEvent(new CustomEvent('push-navigate', { detail })), 0);
    } as typeof window.addEventListener;
  }, { screen: 'home', todos: true, bandId: OTHER, notificationId: NOTICE_ID });
  const db = await app.readDb();
  secondBand(db, '10000001-0000-4000-8000-000000000001');
  await app.page.evaluate(({ k, v }) => localStorage.setItem(k, v), { k: DB_KEY, v: JSON.stringify(db) });
  await app.page.reload();
  // It starts from its copy, on the band it knows: the new one is not there to ask about yet.
  await expect(app.page.getByRole('button', { name: app.t('Home'), exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(question(app)).toHaveCount(0);
  await answer(app, app.t('Switch to {band}', { band: BAND }));
  await onItsHome(app);
});

test('to-dos of a band they left: Home opens and the notice is read, as before', async ({ app }) => {
  await seedNotice(app, NOTICE);
  await app.tab('Calendar');
  await tapPush(app, NOTICE);
  await expect.poll(() => noticeRead(app), { timeout: 15_000 }).toBe(true);
  await expect(question(app)).toHaveCount(0);
});

test('@smoke a date hold of another band still opens at once', async ({ app }) => {
  await app.editDb((db, { me }) => {
    secondBand(db, me);
    db.events.find((e) => e.title === SEED.tentativeGig)!.band_id = OTHER;
  });
  const hold: Notice = { type: 'date_hold', data: { event_id: (await app.readDb()).events.find((e) => e.title === SEED.tentativeGig)!.id, band_id: OTHER } };
  await seedNotice(app, hold);
  await app.tab('Calendar');
  await tapPush(app, hold);
  // Read only once its screen is open: nothing was asked before.
  await expect.poll(() => noticeRead(app)).toBe(true);
  await expect(question(app)).toHaveCount(0);
});
