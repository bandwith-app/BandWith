import { test, expect, type App } from '../fixtures';
import { eventDetail, eventOptionsButton, openEvent, openEventOptions, SEED, systemBack } from '../support/flows';
import { setReadFaults } from '../support/b2';

/**
 * Hand check of Dec 22 (Duo and iPhone): with a gig open, another gig opened by its notification and
 * Back, the first one had lost the user's answer, or Accept / Decline when it still waited for one.
 * Its page comes back as it was, up to date, and answers for itself.
 */
type Db = Awaited<ReturnType<App['readDb']>>;
const eventOf = (db: Db, title: string) => db.events.find((e) => e.title === title)!;
const push = (app: App, eventId: string) =>
  app.page.evaluate((id) => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'event', eventId: id } })), eventId);

/** The user's answers, and each event's id. */
async function answers(app: App, set: Record<string, 'pending' | 'confirmed'>) {
  await app.editDb((db, { me }) => {
    for (const [title, status] of Object.entries(set))
      for (const m of db.event_members)
        if (m.event_id === eventOf(db, title).id && m.user_id === me) Object.assign(m, { status, responded_at: status === 'pending' ? null : '2026-11-15T12:00:00.000Z' });
    // No pop-up about an invitation at launch.
    db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
  });
  const db = await app.readDb();
  return (title: string) => eventOf(db, title).id as string;
}
const myAnswer = async (app: App, title: string) => {
  const db = await app.readDb();
  return db.event_members.find((m) => m.event_id === eventOf(db, title).id && m.user_id === '10000001-0000-4000-8000-000000000001')?.status;
};
const page = (app: App, title: string) => eventDetail(app).filter({ hasText: title });
const going = (app: App, title: string) => page(app, title).getByTestId('ed-gig-answered');
const bar = (app: App, title: string) => page(app, title).getByTestId('ed-answer-bar');
const over = async (app: App, id: string, title: string) => {
  await push(app, id);
  await expect(page(app, title)).toBeVisible();
  await app.settle();
};
const A = SEED.wedding;
const B = SEED.gigToday;
const R = SEED.rehearsalTomorrow;

test.use({ role: 'member' });

for (const tag of ['', ' @duo-book']) {
  test(`Back from another gig: the answer given is still there, and Drop out${tag}`, async ({ app }) => {
    const id = await answers(app, { [A]: 'confirmed', [B]: 'confirmed' });
    await openEvent(app, A);
    await expect(going(app, A)).toBeVisible();
    await over(app, id(B), B);
    await systemBack(app);
    await expect(page(app, A)).toBeVisible();
    await expect(going(app, A)).toBeVisible();
    await expect(eventOptionsButton(app)).toBeVisible();
    await expect((await openEventOptions(app)).getByRole('button', { name: app.t('Drop out of this gig') })).toBeVisible();
  });

  test(`Back from another gig: Accept is still there, and answers the gig on screen${tag}`, async ({ app }) => {
    const id = await answers(app, { [A]: 'pending', [B]: 'pending' });
    await openEvent(app, A);
    await expect(bar(app, A)).toBeVisible();
    await over(app, id(B), B);
    await systemBack(app);
    await expect(page(app, A)).toBeVisible();
    await expect(bar(app, A).getByRole('button', { name: app.t('DECLINE'), exact: true })).toBeVisible();
    await bar(app, A).getByRole('button', { name: app.t('ACCEPT'), exact: true }).click();
    await expect.poll(() => myAnswer(app, A)).toBe('confirmed');
    expect(await myAnswer(app, B), 'the other gig still waits').toBe('pending');
    await expect(going(app, A)).toBeVisible();
  });
}

test('Back from another gig: a rehearsal keeps its answer to change, or to give', async ({ app }) => {
  for (const status of ['confirmed', 'pending'] as const) {
    const id = await answers(app, { [R]: status, [B]: 'confirmed' });
    await openEvent(app, R);
    const card = status === 'pending' ? bar(app, R) : page(app, R).getByRole('button', { name: app.t('Change'), exact: true });
    await expect(card, status).toBeVisible();
    await over(app, id(B), B);
    await systemBack(app);
    await expect(page(app, R), status).toBeVisible();
    await expect(card, `${status}: back`).toBeVisible();
  }
});

test('two Backs in a row over slow replies: each gig shows its own answer, never another’s', async ({ app }) => {
  const id = await answers(app, { [A]: 'pending', [B]: 'confirmed', [R]: 'confirmed' });
  await openEvent(app, A);
  await expect(bar(app, A)).toBeVisible();
  await setReadFaults(app, { event_members: 'slow' });
  await over(app, id(R), R);
  await over(app, id(B), B);
  await systemBack(app);
  await systemBack(app);
  await expect(page(app, A)).toBeVisible();
  await expect(bar(app, A), 'at once, as it was').toBeVisible({ timeout: 1000 });
  await app.page.waitForTimeout(3500);
  await expect(bar(app, A)).toBeVisible();
  await expect(going(app, A)).toHaveCount(0);
});

test('Back with no reply from the server: what the page showed stays; taken off the gig meanwhile, it goes', async ({ app }) => {
  const id = await answers(app, { [A]: 'pending', [B]: 'confirmed' });
  await openEvent(app, A);
  await expect(bar(app, A)).toBeVisible();
  await setReadFaults(app, { event_members: 'fail' });
  await over(app, id(B), B);
  await systemBack(app);
  await expect(page(app, A)).toBeVisible();
  await app.page.waitForTimeout(1000);
  await expect(bar(app, A)).toBeVisible();

  await setReadFaults(app, {});
  await over(app, id(B), B);
  await app.page.evaluate((event) => {
    const db = (window as unknown as { __bwDemoDb: () => { event_members: Array<Record<string, unknown>> } }).__bwDemoDb();
    db.event_members = db.event_members.filter((m) => !(m.event_id === event && m.user_id === '10000001-0000-4000-8000-000000000001'));
  }, id(A));
  await systemBack(app);
  await expect(page(app, A)).toBeVisible();
  await expect(bar(app, A)).toHaveCount(0);
  await expect(going(app, A), 'no answer is claimed').toHaveCount(0);
});

test('Back: what changed on the gig meanwhile shows', async ({ app }) => {
  const id = await answers(app, { [A]: 'confirmed', [B]: 'confirmed' });
  await openEvent(app, A);
  await over(app, id(B), B);
  await app.page.evaluate((event) => {
    const db = (window as unknown as { __bwDemoDb: () => { events: Array<Record<string, unknown>> } }).__bwDemoDb();
    Object.assign(db.events.find((e) => e.id === event)!, { venue: 'Pier 40 Hall', venue_name: 'Pier 40 Hall' });
    // The list is read again, as when the band's live update comes.
    window.dispatchEvent(new Event('online'));
  }, id(A));
  await app.page.waitForTimeout(1500);
  await systemBack(app);
  await expect(page(app, A)).toContainText(/Pier 40 Hall/i);
});
