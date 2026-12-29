import { expect } from '../fixtures';
import type { App } from '../fixtures';
import { back, eventDetail, eventOption, eventOptionRows, escapeRe, openEvent, SEED } from '../support/flows';
import { openWith } from '../support/rehearsal';
import { rsvpGig, rsvpRehearsal } from './rsvp.model.ts';
import { stepsFor, type Ctx } from './steps.ts';

const ME = '10000001-0000-4000-8000-000000000001';

/** Opens the app with Leo's answer to `title` set (and, optionally, the event moved). */
async function seedAnswer(app: App, title: string, status: string, moveDays: number | null = null, weekly = false) {
  // openWith runs the mutation's source in the page: the values go in as literals.
  const body = `(db, ids) => {
    const ev = ids.byTitle(${JSON.stringify(title)});
    for (const m of db.event_members) if (m.event_id === ev.id && m.user_id === ids.me) {
      m.status = ${JSON.stringify(status)};
      m.responded_at = ${JSON.stringify(status)} === 'pending' ? null : m.responded_at;
    }
    if (${JSON.stringify(moveDays)} !== null) {
      const d = new Date('2026-11-16T12:00:00Z');
      d.setUTCDate(d.getUTCDate() + ${JSON.stringify(moveDays)});
      ev.event_date = d.toISOString().slice(0, 10);
    }
    if (${JSON.stringify(weekly)}) { ev.is_recurring = true; ev.recurrence_rule = { frequency: 'weekly', interval: 1 }; }
    // Somebody to tell: Marta runs the band (as a member, Leo leaves it with no admin).
    const marta = ids.byName('Marta C.');
    for (const m of db.band_members) if (m.user_id === marta.id) m.role = 'admin';
    // No pop-up about it on launch: the test opens the event itself.
    db.notifications = db.notifications.filter((n) => n.type !== 'event_invite');
  }`;
  // eslint-disable-next-line no-new-func
  await openWith(app, new Function(`return ${body}`)() as never);
}

const radio = (app: App, name: string) => app.page.getByRole('radio', { name: app.t(name), exact: true });
const btn = (app: App, name: string) => app.page.getByRole('button', { name: app.t(name), exact: true });

async function myStatus(app: App, title: string) {
  const db = await app.readDb();
  const e = db.events.find((x) => x.title === title)!;
  return db.event_members.find((m) => m.event_id === e.id && m.user_id === ME)?.status;
}

async function noMaybe(app: App) {
  await expect(app.page.getByRole('button', { name: /^maybe$/i })).toHaveCount(0);
  await expect(app.page.getByRole('radio', { name: /maybe/i })).toHaveCount(0);
}

/** The answer buttons on the event's page (Home, under it, has the same words on its own card). */
const pageBtn = (app: App, name: string) => eventDetail(app).getByRole('button', { name: app.t(name), exact: true });
/** My answer on the page, in words: a gig's "You're in", a rehearsal's beside its hours. */
const myAnswer = (app: App) =>
  eventDetail(app).getByTestId('ed-gig-answered').or(eventDetail(app).getByTestId('rsvp-answer')).filter({ hasText: app.t("You're in") }).filter({ visible: true }).first();

/** The event's card in the calendar agenda (none once the member is out). */
const agendaCard = (app: App, title: string) =>
  app.page.getByRole('button', { name: new RegExp(escapeRe(title), 'i') });

/** Case 77 (Dec 20 feedback): a yes keeps the page open on the answer, to read the details. */
async function answeredGoing(app: App, title: string, toast: string) {
  await expect(app.page.getByText(app.t(toast)).first()).toBeVisible();
  await expect(eventDetail(app)).toBeVisible();
  await expect(myAnswer(app)).toBeVisible();
  await expect.poll(() => myStatus(app, title)).toBe('confirmed');
  await app.check(`${title}: going`);
}

async function answeredOut(app: App, title: string) {
  // App 2.0: the page closes at once, Undo stays for ten seconds, then the answer is sent.
  const said = app.page.getByText(app.t("You can't make it. The band's admins will be told."));
  // One that repeats, out of all of it.
  await expect(said.or(app.page.getByText(app.t("You can't make any of its dates. The band's admins will be told."))).first()).toBeVisible();
  await expect(eventDetail(app)).toBeHidden();
  await expect(quietRow(app, title)).toContainText(app.t("You can't make it"));
  await expect.poll(() => myStatus(app, title), { timeout: 20_000 }).toBe('declined');
  await expect(quietRow(app, title).getByTestId('change-answer')).toHaveAccessibleName(`${app.t('I can make it')}: ${title}`);
  await app.check(`${title}: out`);
}

/** A date the member said no to, in the calendar. */
const quietRow = (app: App, title: string) =>
  app.page.locator('[data-testid="date-row"], [data-testid="series-card"]').filter({ hasText: title, has: app.page.getByTestId('change-answer') }).filter({ visible: true }).first();

async function changeMind({ app }: Ctx, title: string) {
  await quietRow(app, title).getByRole('button', { name: `${app.t('I can make it')}: ${title}`, exact: true }).click();
  await expect(quietRow(app, title).getByRole('button', { name: `${app.t('Undo')}: ${title}`, exact: true })).toBeVisible();
}

async function answeredBackIn(app: App, title: string) {
  await expect.poll(() => myStatus(app, title), { timeout: 20_000 }).toBe('confirmed');
  await expect(agendaCard(app, title).first()).toBeVisible();
  await expect(app.page.getByRole('button', { name: `${app.t('I can make it')}: ${title}`, exact: true })).toHaveCount(0);
  await app.check(`${title}: in again`);
}

async function maybePrompt(c: Ctx) {
  const { app } = c;
  await expect(app.page.getByText(app.t("Your answer was Maybe. Can you say yes or no now?"))).toBeVisible();
  await expect(radio(app, "I'm in")).toHaveAttribute('aria-checked', 'false');
  await expect(radio(app, "I can't")).toHaveAttribute('aria-checked', 'false');
  await noMaybe(app);
  await app.check('legacy maybe prompt');
}

/** Nothing open yet: each path's first event seeds the answer and opens the app. */
const start = async (_c: Ctx) => {};

const GIG = SEED.wedding;

export const rsvpGigSteps = stepsFor(rsvpGig, {
  boot: async () => {},
  states: {
    start,
    invited: async ({ app }) => {
      await expect(eventDetail(app).getByText(app.t('Are you in?'))).toBeVisible();
      await expect(pageBtn(app, "I'm in")).toBeVisible();
      await expect(pageBtn(app, "I can't")).toBeVisible();
      await noMaybe(app);
      await app.check('gig invite');
    },
    maybePrompt,
    going: ({ app }) => answeredGoing(app, GIG, "You're in"),
    goingOpen: async ({ app }) => {
      // Drop out is in the page's Options (U2.2 part 2).
      expect(await eventOptionRows(app), 'Options has Drop out').toContain('drop');
      // Who plays it has the chat as a row of the band's list.
      await expect(eventDetail(app).getByRole('button', { name: app.t('Event chat') }).first()).toBeVisible();
      await expect(pageBtn(app, "I'm in")).toHaveCount(0);
      await expect(radio(app, "I'm in")).toHaveCount(0);
      await app.check('gig, going');
    },
    dropPrompt: async ({ app }) => {
      const ask = app.page.getByRole('dialog', { name: app.t('Drop out?') });
      await expect(ask).toBeVisible();
      await expect(ask.getByRole('button', { name: app.t('Confirm drop'), exact: true })).toBeVisible();
      await expect(ask.getByRole('button', { name: app.t('Cancel'), exact: true }).last()).toBeVisible();
    },
    out: ({ app }) => answeredOut(app, GIG),
    backIn: ({ app }) => answeredBackIn(app, GIG),
    past: async ({ app }) => {
      await expect(eventDetail(app).getByText(app.t('PAST GIG')).first()).toBeVisible();
      for (const b of ["I'm in", "I can't"]) await expect(pageBtn(app, b)).toHaveCount(0);
      expect(await eventOptionRows(app), 'no Drop out on a past gig').not.toContain('drop');
      await expect(app.page.getByRole('radio')).toHaveCount(0);
      await expect(btn(app, 'VIEW SETLIST')).toBeVisible();
      await app.check('past gig');
    },
  },
  events: {
    INVITED: async ({ app }) => {
      await seedAnswer(app, GIG, 'pending');
      await openEvent(app, GIG);
    },
    OLD_MAYBE: async ({ app }) => {
      await seedAnswer(app, GIG, 'maybe');
      await openEvent(app, GIG);
    },
    ALREADY_GOING: async ({ app }) => {
      await seedAnswer(app, GIG, 'confirmed');
      await openEvent(app, GIG);
    },
    PAST_GIG: async ({ app }) => {
      await seedAnswer(app, 'Uptown Fest Opening', 'pending');
      await openEvent(app, 'Uptown Fest Opening');
    },
    ACCEPT: async ({ app }) => pageBtn(app, "I'm in").click(),
    DECLINE: async ({ app }) => pageBtn(app, "I can't").click(),
    GOING: async ({ app }) => radio(app, "I'm in").click(),
    CANT: async ({ app }) => radio(app, "I can't").click(),
    REOPEN: async ({ app }) => {
      // A yes keeps the gig open (case 77): leave it, then open it again.
      if (await eventDetail(app).isVisible()) {
        await back(app);
        await expect(eventDetail(app)).toBeHidden();
      }
      await expect(agendaCard(app, GIG).first()).toBeVisible();
      await openEvent(app, GIG);
      // The member reads the gig: it must stay open meanwhile.
      await expect(eventDetail(app)).toBeVisible();
      await app.page.waitForTimeout(3000);
      await expect(eventDetail(app), 'the reopened gig stays open').toBeVisible();
    },
    DROP_OUT: async ({ app }) => eventOption(app, 'Drop out of this gig'),
    CONFIRM_DROP: async ({ app }) =>
      app.page.getByRole('dialog', { name: app.t('Drop out?') }).getByRole('button', { name: app.t('Confirm drop'), exact: true }).click(),
    CHANGE_MIND: (c) => changeMind(c, GIG),
    KEEP: async ({ app }) => {
      const ask = app.page.getByRole('dialog', { name: app.t('Drop out?') });
      await ask.getByRole('button', { name: app.t('Cancel'), exact: true }).last().click();
      await expect(ask).toBeHidden();
    },
  },
});

const REH = SEED.rehearsalTomorrow;
/** Which dates a no is for, on one that repeats (355); tomorrow is Nov 17. */
const whichDates = (app: App) => app.page.getByRole('dialog', { name: app.t('Which dates can’t you make?') });

export const rsvpRehearsalSteps = stepsFor(rsvpRehearsal, {
  boot: async () => {},
  states: {
    start,
    invited: async ({ app }) => {
      await expect(eventDetail(app).getByText(app.t('Are you coming?'))).toBeVisible();
      await expect(radio(app, "I'm in")).toHaveAttribute('aria-checked', 'false');
      await expect(radio(app, "I can't")).toHaveAttribute('aria-checked', 'false');
      await expect(eventDetail(app).getByText(new RegExp(escapeRe(app.t('Answer by {date} so the admin can confirm the room.', { date: '§' })).replace('§', '.+')))).toBeVisible();
      await noMaybe(app);
      await app.check('rehearsal invite');
    },
    maybePrompt,
    going: ({ app }) => answeredGoing(app, REH, "You're going"),
    goingOpen: async ({ app }) => {
      await expect(myAnswer(app)).toBeVisible();
      await expect(btn(app, 'Change')).toBeVisible();
      await expect(radio(app, "I'm in")).toHaveCount(0);
      await app.check('rehearsal, going');
    },
    changing: async ({ app }) => {
      await expect(radio(app, "I'm in")).toHaveAttribute('aria-checked', 'true');
      await expect(radio(app, "I can't")).toHaveAttribute('aria-checked', 'false');
      await expect.poll(() => myStatus(app, REH)).toBe('confirmed');
    },
    out: ({ app }) => answeredOut(app, REH),
    backIn: ({ app }) => answeredBackIn(app, REH),
    inEveryWeek: async ({ app }) => {
      await expect(myAnswer(app)).toBeVisible();
      await expect(pageBtn(app, 'I can make it')).toHaveCount(0);
    },
    whichDates: async ({ app }) => {
      await expect(whichDates(app).getByRole('button', { name: /17/ })).toBeVisible();
      await expect(whichDates(app).getByRole('button', { name: app.t('All dates'), exact: true })).toBeVisible();
      await app.check('which dates?');
    },
    outOneNight: async ({ app }) => {
      await expect(eventDetail(app).getByTestId('rsvp-answer').filter({ hasText: /17/, visible: true }).first()).toBeVisible();
      await expect(pageBtn(app, 'I can make it').filter({ visible: true }).first()).toBeVisible();
      expect(await myStatus(app, REH), 'in for the others').toBe('confirmed');
      await app.check('out for one date');
    },
    past: async ({ app }) => {
      await expect(eventDetail(app)).toBeVisible();
      await expect(app.page.getByRole('radio')).toHaveCount(0);
      await expect(eventDetail(app).getByText(app.t('Are you coming?'))).toHaveCount(0);
      await app.check('past rehearsal');
    },
  },
  events: {
    INVITED: async ({ app }) => {
      await seedAnswer(app, REH, 'pending');
      await openEvent(app, REH);
    },
    OLD_MAYBE: async ({ app }) => {
      await seedAnswer(app, REH, 'maybe');
      await openEvent(app, REH);
    },
    EVERY_WEEK: async ({ app }) => {
      await seedAnswer(app, REH, 'confirmed', null, true);
      await openEvent(app, REH);
    },
    CANT_ASKED: async ({ app }) => eventOption(app, 'Drop out of this rehearsal'),
    ONLY_THIS_DATE: async ({ app }) => whichDates(app).getByRole('button', { name: /17/ }).click(),
    ALL_DATES: async ({ app }) => whichDates(app).getByRole('button', { name: app.t('All dates'), exact: true }).click(),
    CAN_AFTER_ALL: async ({ app }) => pageBtn(app, 'I can make it').filter({ visible: true }).first().click(),
    PAST_REHEARSAL: async ({ app }) => {
      await seedAnswer(app, REH, 'pending', -2);
      await openPastEvent(app, REH);
    },
    GOING: async ({ app }) => radio(app, "I'm in").click(),
    CHANGE_MIND: (c) => changeMind(c, REH),
    CANT: async ({ app }) => radio(app, "I can't").click(),
    REOPEN: async ({ app }) => {
      // An answer keeps a rehearsal open (handleRespond): leave it, then open it again.
      if (await eventDetail(app).isVisible()) {
        await back(app);
        await expect(eventDetail(app)).toBeHidden();
      }
      // Opened from Search (Duo Laptop's Planner): Back lands on the results,
      // where openEvent finds it.
      await openEvent(app, REH);
    },
    CHANGE: async ({ app }) => btn(app, 'Change').click(),
    SAME_ANSWER: async ({ app }) => {
      await radio(app, "I'm in").click();
      await app.settle();
    },
  },
});

/** Past events sit in the calendar's archive: find them with Search. */
async function openPastEvent(app: App, title: string) {
  await app.tab('Calendar');
  await app.page.getByRole('button', { name: app.t('Search events'), exact: true }).filter({ visible: true }).first().click();
  await app.page.getByPlaceholder(app.t('Search title, venue, city, client…')).filter({ visible: true }).first().fill(title);
  await app.settle();
  const results = app.page.getByRole('dialog', { name: app.t('Search events') }).last();
  await results.getByRole('button', { name: new RegExp(escapeRe(title), 'i') }).first().click();
  await expect(eventDetail(app)).toBeVisible();
  await app.settle();
}
