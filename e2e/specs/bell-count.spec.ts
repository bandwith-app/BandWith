import { test, expect, type App } from '../fixtures';
import { setReadFaults, setWriteFaults } from '../support/b2';
import { SEED, systemBack } from '../support/flows';

/**
 * Owner, Dec 22: "when I tap the new notification the number must disappear,
 * because I read it; instead sometimes it stays there". Opening takes any
 * notification off the bell's number, an invitation and a poll too, and only
 * an answer takes those off "Your turn". It holds after a reload,
 * against a list asked for before the tap, and when the save fails.
 * Dec 27: looking at the list is enough, once one leaves it. The tests about
 * opening one have only that one new, so the others don't change the number.
 */

test.use({ role: 'admin' });

const INVITE = `Gig invitation: ${SEED.wedding}`;
const POLL = 'Vote on rehearsal dates';
const NEWS = 'Load-in moved to 5 PM';

const vis = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true }).filter({ visible: true });
const bell = (app: App) => app.page.getByRole('button', { name: new RegExp(`^${app.t('Notifications')}(,|$)`) }).filter({ visible: true }).first();
/** The number on the bell, as its name says it. */
const number = async (app: App) => Number(/\d+/.exec((await bell(app).getAttribute('aria-label')) ?? '')?.[0] ?? 0);
/** 2.0: a question's row carries the gig's or the poll's name, not the notice's words. */
const SHOWN: Record<string, string> = { [INVITE]: SEED.wedding, [POLL]: SEED.poll };
const row = (app: App, title: string) => app.page.locator('[data-inbox-row] [data-card-primary]').filter({ hasText: SHOWN[title] ?? title }).filter({ visible: true }).first();

async function withThree(app: App, only?: string) {
  await app.editDb((db, { me }) => {
    const wedding = db.events.find((e) => e.title === 'Hudson Valley Wedding')!;
    for (const m of db.event_members) if (m.event_id === wedding.id && m.user_id === me) { m.status = 'pending'; m.responded_at = null; }
    const poll = (db.rehearsal_polls as Array<{ id: string }>)[0];
    const add = (n: number, type: string, title: string, data: Record<string, unknown>) => ({
      id: `e2eb0000-0000-4000-8000-00000000000${n}`, user_id: me, band_id: wedding.band_id, type, title, body: '', data, read: false, priority: 'normal',
      reference_id: null, reference_type: null, created_at: new Date(Date.now() - n * 60_000).toISOString(), archived: false, read_at: !only || title === only ? null : new Date().toISOString(),
    });
    db.notifications = [
      ...db.notifications.filter((n) => n.user_id !== me),
      add(1, 'event_update', 'Load-in moved to 5 PM', { event_id: wedding.id }),
      add(2, 'event_invite', 'Gig invitation: Hudson Valley Wedding', { event_id: wedding.id, event_title: wedding.title, event_type: 'gig', requires_rsvp: true }),
      add(3, 'rehearsal_poll', 'Vote on rehearsal dates', { poll_id: poll.id }),
    ];
  });
  await expect.poll(() => number(app)).toBe(only ? 1 : 3);
}

async function openInbox(app: App) {
  await bell(app).click();
  await expect(vis(app, 'Close notifications').first()).toBeVisible();
  await app.settle();
}

/** The bell can be tapped: on screen, with no page over it (the Inbox and a notification's page cover it). */
const bellInFront = async (app: App) =>
  (await bell(app).count()) > 0 &&
  (await bell(app).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (el.contains(top) || top.contains(el));
  }));

/** Back, as many times as this screen needs, until the bell shows its number again. */
async function backToTheBell(app: App) {
  for (let i = 0; i < 5 && (i === 0 || (await vis(app, 'Close notifications').count()) > 0 || !(await bellInFront(app))); i++) {
    await systemBack(app);
    await app.settle();
  }
  expect(await vis(app, 'Close notifications').count()).toBe(0);
  await expect.poll(() => bellInFront(app)).toBe(true);
}

test('@smoke looking at the list takes them off the number, once one leaves it; the unanswered ones stay under "Your turn"', async ({ app }) => {
  test.slow(['duo-laptop', 'duo-open'].includes(test.info().project.name), 'three visits to the notifications');
  await withThree(app);
  await openInbox(app);
  const dots = app.page.getByLabel(app.t('Unread'), { exact: true }).filter({ visible: true });
  // Each one on screen for more than a second, also where they don't all fit.
  for (const title of [INVITE, POLL, NEWS]) {
    await row(app, title).scrollIntoViewIfNeeded();
    await app.page.waitForTimeout(1600);
  }
  expect(await dots.count(), 'their marks stay while the list is open').toBe(3);
  await backToTheBell(app);
  await expect.poll(() => number(app), { message: 'after leaving the list' }).toBe(0);
  for (const again of [false, true]) {
    if (again) {
      // A full load of the page, as a reload.
      await app.open();
      await expect(bell(app)).toBeVisible();
      await expect.poll(() => number(app), { message: 'after a reload' }).toBe(0);
    }
    await openInbox(app);
    await expect(app.page.getByRole('group', { name: app.t('Your turn'), exact: true }).filter({ visible: true }).first()).toBeVisible();
    await expect(row(app, INVITE)).toBeVisible();
    await expect(row(app, POLL)).toBeVisible();
    if (!again) await app.page.screenshot({ path: `e2e/.results/shots/bell-opened-${test.info().project.name}.png` });
    // Nothing is unread.
    await app.page.getByRole('button', { name: new RegExp(`^${app.t('Unread')}`) }).filter({ visible: true }).first().click();
    await expect(app.page.getByText(app.t('All caught up'), { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await backToTheBell(app);
  }
});

test('a list asked for before the tap, and answered after it, does not bring the number back', async ({ app }) => {
  await withThree(app, NEWS);
  await openInbox(app);
  await setReadFaults(app, { notifications: 'slow' });
  // Back online: everything on screen is asked for again, slowly.
  await app.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await setReadFaults(app, {});
  await row(app, NEWS).click();
  await app.settle();
  await backToTheBell(app);
  await expect.poll(() => number(app)).toBe(0);
  await app.page.waitForTimeout(2500);
  expect(await number(app)).toBe(0);
});

test('a save that fails does not bring the number back, and goes again later', async ({ app }) => {
  await withThree(app, NEWS);
  await setWriteFaults(app, { 'notifications.update': 'fail' });
  await openInbox(app);
  await row(app, NEWS).click();
  await app.settle();
  await backToTheBell(app);
  await expect.poll(() => number(app)).toBe(0);
  await app.page.waitForTimeout(1000);
  expect(await number(app)).toBe(0);
  // A reload: the server works again and gets what it missed.
  await app.open();
  await expect.poll(() => number(app)).toBe(0);
  await expect.poll(async () => (await app.readDb()).notifications.find((n) => n.title === NEWS)?.read).toBe(true);
});

test('an invitation opened and not answered: off the number, still to answer', async ({ app }) => {
  await withThree(app, INVITE);
  await openInbox(app);
  await row(app, INVITE).click();
  await app.settle();
  await backToTheBell(app);
  await expect.poll(() => number(app)).toBe(0);
  expect((await app.readDb()).notifications.find((n) => n.title === INVITE)?.read).toBe(false);
});

test('a poll already voted on elsewhere asks nothing more once it is opened', async ({ app }) => {
  await withThree(app, POLL);
  await app.editDb((db, { me }) => {
    const option = (db.rehearsal_poll_options as Array<{ id: string; poll_id: string }>)[0];
    (db.rehearsal_poll_votes as Array<Record<string, unknown>>).push({ id: 'e2eb0000-0000-4000-8000-0000000000a1', poll_id: option.poll_id, option_id: option.id, user_id: me, created_at: new Date().toISOString() });
  });
  await openInbox(app);
  await row(app, POLL).click();
  await expect.poll(async () => (await app.readDb()).notifications.find((n) => n.title === POLL)?.read).toBe(true);
  await backToTheBell(app);
  await expect.poll(() => number(app)).toBe(0);
});
