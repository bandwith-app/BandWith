import { test, expect, type App } from '../fixtures';
import { back, escapeRe, eventDetail, openEvent, openEventHere, SEED } from '../support/flows';
import { waitingInvite } from '../support/launchAsk';

/**
 * RSVP (#174): a member answers a gig or a rehearsal with I'm in or I can't
 * only; "Maybe" is gone. An answer saved as "maybe" by an older version
 * asks the member to choose again.
 *
 * Known open bug on main: the legacy "maybe" prompt is missing on gigs.
 */

/** Sets Leo's answer on one event, as the database would hold it. */
async function setMyAnswer(app: App, title: string, status: string) {
  await app.editDb((db, { me }) => {
    const ev = db.events.find((e) => e.title === title)!;
    for (const m of db.event_members) {
      if (m.event_id === ev.id && m.user_id === me) {
        m.status = status;
        m.responded_at = status === 'pending' ? null : m.responded_at;
      }
    }
    // Somebody to tell: Marta runs the band (as a member, Leo leaves it with no admin).
    const marta = db.profiles.find((p) => p.full_name === 'Marta C.')!;
    for (const m of db.band_members) if (m.user_id === marta.id) m.role = 'admin';
    // No pop-up asking about it on launch: the test opens the event itself.
    db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
  });
}

/** The two answers, the same words on a rehearsal's card and a gig's invitation (2.0). */
const yes = (app: App) =>
  app.page.getByRole('radio', { name: app.t("I'm in"), exact: true }).or(app.page.getByRole('button', { name: app.t("I'm in"), exact: true }));
const no = (app: App) =>
  app.page.getByRole('radio', { name: app.t("I can't"), exact: true }).or(app.page.getByRole('button', { name: app.t("I can't"), exact: true }));

async function expectGoingOrCant(app: App) {
  await expect(yes(app).first()).toBeVisible();
  await expect(no(app).first()).toBeVisible();
  // No third answer.
  await expect(app.page.getByRole('button', { name: /^maybe$/i })).toHaveCount(0);
  await expect(app.page.getByRole('radio', { name: /maybe/i })).toHaveCount(0);
}

const myStatus = async (app: App, title: string) => {
  const db = await app.readDb();
  const e = db.events.find((x) => x.title === title)!;
  return db.event_members.find((m) => m.event_id === e.id && m.user_id === '10000001-0000-4000-8000-000000000001')?.status;
};

const EVENTS = [
  { kind: 'rehearsal', title: SEED.rehearsalTomorrow },
  { kind: 'gig', title: SEED.wedding },
];

test.describe('member RSVP', () => {
  test.use({ role: 'member' });

  for (const ev of EVENTS) {
    test(`${ev.kind}: only GOING or CAN'T, and the answer sticks`, async ({ app }) => {
      await setMyAnswer(app, ev.title, 'pending');
      await openEvent(app, ev.title);
      await expectGoingOrCant(app);
      await app.check(`${ev.kind} RSVP`);
      await yes(app).first().click();
      await expect.poll(() => myStatus(app, ev.title)).toBe('confirmed');
      await expect(yes(app)).toHaveCount(0);
    });

    test(`${ev.kind}: an old "maybe" asks to choose GOING or CAN'T`, async ({ app }) => {
      await setMyAnswer(app, ev.title, 'maybe');
      await openEvent(app, ev.title);
      // The prompt names the old answer ("Your answer was Maybe…").
      await expect(app.page.getByText(new RegExp(app.t('Maybe'), 'i')).first()).toBeVisible();
      await expectGoingOrCant(app);
      await app.check(`${ev.kind} legacy maybe`);
    });
  }
});

test.describe('member answers a gig invitation, then opens an event at once', () => {
  test.use({ role: 'member' });

  const ANSWERS = [
    // Case 77 (Dec 20 feedback): a yes keeps the gig open on the answer; the member leaves it.
    { button: "I'm in", toast: "You're in", reopen: SEED.wedding, staysOpen: true },
    // Out of the gig: it stays in the calendar, quiet (App 2.0); another event is the one opened next.
    { button: "I can't", toast: "You can't make it. The band's admins will be told.", reopen: SEED.rehearsalTomorrow, staysOpen: false },
  ];

  for (const a of ANSWERS) {
    test(`${a.button}: the event opened right after stays open`, async ({ app }) => {
      await setMyAnswer(app, SEED.wedding, 'pending');
      // Both events from the calendar agenda (no search layer left beneath).
      const card = (title: string) =>
        app.page.getByRole('button', { name: new RegExp(escapeRe(title), 'i') }).filter({ visible: true }).first();
      await app.tab('Calendar');
      await expect(card(SEED.wedding)).toBeVisible();
      await openEventHere(app, SEED.wedding);
      // The page's own answer: Home, under it, has the same words on its card.
      await eventDetail(app).getByRole('button', { name: app.t(a.button), exact: true }).click();
      // A no closes the gig at once and waits ten seconds for its Undo, a yes keeps it open (77); syncing goes on in the background.
      await expect(app.page.getByText(app.t(a.toast)).first()).toBeVisible();
      if (a.staysOpen) {
        await expect(eventDetail(app)).toBeVisible();
        await back(app);
      }
      await expect(eventDetail(app)).toBeHidden();
      await expect(card(a.reopen)).toBeVisible();
      await openEventHere(app, a.reopen);
      // The member reads it while the background sync finishes (about 3 s
      // in the demo): nothing may close it meanwhile.
      await app.page.waitForTimeout(4000);
      await expect(eventDetail(app)).toBeVisible();
      await expect(eventDetail(app).getByText(a.reopen, { exact: false }).first()).toBeVisible();
    });
  }
});

/**
 * P3 (28 Nov): on a phone the answers were below the fold (the end of the
 * RSVP sheet's scroller, under the event's hero). They are in reach at once,
 * on every device and Duo posture.
 */
test.describe('the answer is in reach without scrolling', () => {
  test.use({ role: 'member' });

  test('@smoke the RSVP sheet keeps GOING / CAN\'T and Send on screen', async ({ app }) => {
    // One unanswered gig invitation, nothing else urgent (the member's poll
    // would come first).
    await app.editDb((db, { me }) => {
      const ev = db.events.find((e) => e.title === SEED.wedding)!;
      for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === me) m.status = 'pending';
      db.notifications = db.notifications.filter((n) => n.priority !== 'high');
      db.notifications.push({
        id: 'e2e00000-0000-4000-8000-000000000001',
        user_id: me,
        band_id: ev.band_id,
        type: 'event_invite',
        title: `Gig invitation: ${SEED.wedding}`,
        body: 'Are you in?',
        data: { event_id: ev.id, event_title: SEED.wedding, event_type: 'gig', requires_rsvp: true },
        read: false,
        priority: 'high',
        reference_id: ev.id,
        reference_type: 'event',
        created_at: new Date().toISOString(),
      });
    });
    await waitingInvite(app);
    // UX audit B-15: "Urgent" only within 7 days; the pop-up always has Answer.
    const urgent = app.page.getByRole('alertdialog').filter({ has: app.page.getByRole('button', { name: app.t('Answer'), exact: true }) });
    await expect(urgent).toBeVisible({ timeout: 20_000 });
    await urgent.getByRole('button', { name: app.t('Answer'), exact: true }).click();
    const sheet = app.page.getByRole('dialog', { name: new RegExp(escapeRe(app.t('RSVP: {title}', { title: SEED.wedding }))) });
    await expect(sheet).toBeVisible();
    await app.settle();
    for (const el of [
      sheet.getByRole('radio', { name: app.t("I'm in"), exact: true }),
      sheet.getByRole('radio', { name: app.t("I can't"), exact: true }),
      sheet.getByRole('button', { name: app.t('Send RSVP'), exact: true }),
    ]) {
      await expect(el).toBeInViewport({ ratio: 1 });
    }
    await app.check('RSVP sheet, answers in the footer');
  });

  test('@smoke a pending gig invite answers from the bar at the bottom of the event', async ({ app }) => {
    await setMyAnswer(app, SEED.wedding, 'pending');
    await openEvent(app, SEED.wedding);
    const bar = eventDetail(app).getByTestId('ed-answer-bar');
    await expect(bar).toBeVisible();
    await app.settle();
    await expect(bar.getByRole('button', { name: app.t("I'm in"), exact: true })).toBeInViewport({ ratio: 1 });
    await expect(bar.getByRole('button', { name: app.t("I can't"), exact: true })).toBeInViewport({ ratio: 1 });
    // Nothing on top of them (in Laptop pose the Deck's floating pill).
    for (const name of ["I'm in", "I can't"]) {
      const covered = await bar.getByRole('button', { name: app.t(name), exact: true }).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [0.1, 0.5, 0.9].some((f) => !el.contains(document.elementFromPoint(r.left + r.width * f, r.top + r.height / 2)));
      });
      expect(covered, `${name} is covered`).toBe(false);
    }
    await app.check('event answer bar');
  });
});
