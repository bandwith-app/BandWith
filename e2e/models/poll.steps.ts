import type { Locator } from '@playwright/test';
import { expect } from '../fixtures';
import type { App } from '../fixtures';
import { escapeRe, eventDetail, eventOption, openCreate, openEvent, SEED } from '../support/flows';
import { poll } from './poll.model.ts';
import { stepsFor } from './steps.ts';

export const ME = '10000001-0000-4000-8000-000000000001';
export const JONAH = '10000003-0000-4000-8000-000000000003';
const MARTA = '10000002-0000-4000-8000-000000000002';
const LENA = '10000004-0000-4000-8000-000000000004';
export const SEED_POLL = '100005dc-0000-4000-8000-000000001500';
const TITLE = 'Horn section run-through';

export const builderTitle = (app: App) => app.page.getByRole('textbox', { name: app.t('Poll title'), exact: true }).filter({ visible: true }).first();
const wizardStep1 = (app: App) => app.page.getByPlaceholder(app.t('e.g. New setlist run-through'));
const discardSheet = (app: App) => app.page.getByRole('dialog').filter({ hasText: app.t('Discard this poll?') });
export const publishBtn = (app: App) => app.page.getByRole('button', { name: app.t('Publish poll'), exact: true });

/** A poll's or proposal's row on the Calendar (App 2.0), by its title: its one next step; the rest is in its sheet. */
export const pollRow = (app: App, title: string): Locator =>
  app.page.getByTestId('poll-row').filter({ visible: true, hasText: title }).last();

/** The sheet a poll's row opens: vote, who answered, lock in, decline, withdraw, delete. */
export const pollSheet = (app: App, title: string): Locator =>
  app.page.getByRole('dialog').filter({ has: app.page.getByRole('heading', { name: title, exact: true }) }).last();

/**
 * Home and the Calendar list polls and proposals as rows; a row opens the
 * poll's sheet. The Duo Laptop's Home shows them on the Band desk.
 */
export async function toPolls(app: App) {
  if (await app.page.getByRole('region', { name: app.t('Band desk') }).isVisible()) return;
  await app.tab('Calendar');
}

/** Can a user tap it here (on screen, not under another layer)? */
export const reachable = (l: Locator) => l.first().click({ trial: true, timeout: 2500 }).then(() => true, () => false);

/**
 * The Band desk's "Your turn" row for a poll or proposal (it names the poll), the Duo Laptop's way to
 * it: its action button (Vote / Build poll). Since the UX audit 12-15 (A-2) the desk shows Home's list.
 */
export const actionItem = (app: App, title: string) =>
  app.page
    .getByTestId('your-turn')
    .filter({ visible: true })
    // Laptop: Home's own list (top screen) is inert under the desk; the desk's comes last.
    .last()
    .locator('[data-turn]')
    .filter({ hasText: title })
    .locator('[data-card-primary]')
    .first();

/** Slot pad of the published poll: "MON 23 8 PM–10 PM …" (24-hour "20:00–22:00" outside English). */
const pad = (app: App, day: string) => app.page.getByRole('button', { name: new RegExp(`^${day} (8 PM|20:00)`) }).last();

export async function dbPoll(app: App, title: string) {
  const db = await app.readDb();
  return db.rehearsal_polls.find((p) => p.title === title);
}

/** The lock-in toast: the poll card's, or the vote sheet's (Duo Laptop "Find a date"). */
export const lockedToast = (app: App) =>
  app.page.getByText(app.t('Rehearsal scheduled and added to the calendar!')).or(app.page.getByText(app.t('Rehearsal scheduled and confirmed!'))).first();

/**
 * Opens the poll's sheet from its row (from the Band desk's on the Duo Laptop). In the
 * laptop pose "Find a date" lies over the sheet: `whole` goes through its Details button.
 */
export async function openPoll(app: App, title: string, whole = true) {
  await toPolls(app);
  const row = pollRow(app, title).locator('[data-card-primary]');
  const open = (await reachable(row)) ? row : actionItem(app, title);
  await open.click();
  await expect(pollSheet(app, title)).toBeAttached();
  await app.settle();
  const details = app.page.locator('.bw-fold-split').getByRole('button', { name: new RegExp(`^${escapeRe(app.t('Details'))}( · |$)|^${escapeRe(app.t('Details · Lock in'))}$`) }).filter({ visible: true });
  if (whole && (await details.count())) {
    await details.last().click();
    await app.settle();
  }
}

export async function closePoll(app: App, title: string) {
  await pollSheet(app, title).getByRole('button', { name: app.t('Close'), exact: true }).first().click();
  await expect(pollSheet(app, title)).toHaveCount(0);
  await app.settle();
}

/** Opens the poll's sheet and locks in its first date with Lock in. */
export async function lockInTopPick(app: App, title: string) {
  await openPoll(app, title);
  const sheet = pollSheet(app, title);
  await sheet.getByRole('button', { name: app.t('Lock in'), exact: true }).first().click();
  await sheet.getByRole('button', { name: app.t('Confirm rehearsal') }).click();
  await app.settle();
}

/** The rehearsal a poll was locked into, with its roster. */
async function lockedEvent(app: App, title: string) {
  const db = await app.readDb();
  const p = db.rehearsal_polls.find((x) => x.title === title);
  const ev = p?.confirmed_event_id ? db.events.find((e) => e.id === p.confirmed_event_id) : undefined;
  const roster = ev ? db.event_members.filter((m) => m.event_id === ev.id) : [];
  return { poll: p, event: ev, roster };
}

export const pollSteps = stepsFor(poll, {
  states: {
    home: async ({ app }) => {
      // Home's "Your turn" row (Part U), or on the Duo Laptop the Band desk's
      // action item (the Home under the desk is out of reach there).
      const row = app.page.getByRole('button', { name: `${app.t('Vote')}: ${app.t('Pick a rehearsal date')}` });
      await expect(row.or(actionItem(app, SEED.poll)).filter({ visible: true }).first()).toBeVisible();
    },
    builderEmpty: async ({ app }) => {
      // The usual title is only offered (12-02 #6): empty field, the suggestion as
      // placeholder and a ✓ on the right that makes it the value.
      await expect(builderTitle(app)).toHaveValue('');
      await expect(builderTitle(app)).toHaveAttribute('placeholder', app.t('Upcoming Rehearsal Availability'));
      await expect(app.page.getByRole('button', { name: app.t('Use {name}', { name: app.t('Upcoming Rehearsal Availability') }) })).toBeVisible();
      // Phone and Duo builder: the days picked are offered on Publish (UX review
      // Dec 15), so it is on and says which; the tablet composer adds a day
      // only when it is tapped, so it stays off until then.
      const pending = app.page.getByText(app.t('Publish offers the days picked above:'), { exact: false });
      if (await pending.count()) await expect(publishBtn(app).filter({ visible: true }).first()).toBeEnabled();
      else await expect(publishBtn(app)).toBeDisabled();
      await app.check('poll builder');
    },
    builderTyped: async ({ app }) => {
      await expect(builderTitle(app)).toHaveValue(TITLE);
      await expect(discardSheet(app)).toHaveCount(0);
    },
    discardPrompt: async ({ app }) => {
      await expect(discardSheet(app)).toBeVisible();
      await expect(discardSheet(app).getByRole('button', { name: app.t('Keep editing'), exact: true }).last()).toBeVisible();
      await expect(discardSheet(app).getByRole('button', { name: app.t('Discard'), exact: true })).toBeVisible();
      await app.check('discard this poll?');
    },
    wizardKeepsTitle: async ({ app }) => {
      await expect(wizardStep1(app)).toHaveValue(TITLE);
      await expect(builderTitle(app)).toBeHidden();
      await expect(discardSheet(app)).toHaveCount(0);
      expect(await dbPoll(app, TITLE)).toBeUndefined();
    },
    wizard: async ({ app }) => {
      await expect(wizardStep1(app)).toBeVisible();
      await expect(builderTitle(app)).toBeHidden();
      await expect(discardSheet(app)).toHaveCount(0);
      expect(await dbPoll(app, TITLE)).toBeUndefined();
    },
    builderReady: async ({ app }) => {
      await expect(app.page.getByRole('heading', { name: new RegExp(`${escapeRe(app.t('Candidate slots'))} · 4`) })).toBeVisible();
      await expect(publishBtn(app)).toBeEnabled();
    },
    published: async ({ app }) => {
      await expect(app.page.getByText(app.t('Rehearsal availability poll published to band!'))).toBeVisible();
      await toPolls(app);
      await expect(pollRow(app, TITLE)).toContainText(app.t('{answered} of {total} answered', { answered: 0, total: 5 }));
      const p = await dbPoll(app, TITLE);
      expect(p?.status).toBe('polling');
      expect(p?.invited_user_ids ?? []).toEqual([]);
      await app.check('published poll');
    },
    voted: async ({ app }) => {
      await expect(pad(app, 'MON 23')).toHaveAttribute('aria-pressed', 'true');
      await expect(pad(app, 'TUE 24')).toHaveAttribute('aria-pressed', 'false');
      const p = await dbPoll(app, TITLE);
      await expect
        .poll(async () => {
          const db = await app.readDb();
          const days = db.rehearsal_poll_votes
            .filter((v) => v.poll_id === p?.id && v.user_id === ME)
            .map((v) => db.rehearsal_poll_options.find((o) => o.id === v.option_id)?.proposed_date);
          return days;
        }, { timeout: 15_000 })
        .toEqual(['2026-11-23']);
      await app.check('poll after fast votes');
    },
    lockedIn: async ({ app }) => {
      await expect(lockedToast(app)).toBeVisible();
      await expect.poll(async () => (await lockedEvent(app, TITLE)).poll?.status).toBe('confirmed');
      const { event, roster } = await lockedEvent(app, TITLE);
      expect(event?.event_date).toBe('2026-11-23');
      expect(roster.find((m) => m.user_id === ME)?.status).toBe('confirmed');
      await app.tab('Calendar');
      await expect(app.page.getByRole('button', { name: new RegExp(escapeRe(TITLE), 'i') }).first()).toBeVisible();
      await app.check('calendar with the locked-in rehearsal');
    },
    rehearsalCancelled: async ({ app }) => {
      await expect(eventDetail(app)).toBeHidden();
      await expect(app.page.getByRole('button', { name: new RegExp(escapeRe(TITLE), 'i') })).toHaveCount(0);
      const db = await app.readDb();
      expect(db.events.filter((e) => e.title === TITLE)).toHaveLength(0);
    },
    pollDeleted: async ({ app }) => {
      await expect(app.page.getByText(app.t('Rehearsal poll deleted.'))).toBeVisible();
      await expect(app.page.getByTestId('poll-row').filter({ hasText: TITLE })).toHaveCount(0);
      expect(await dbPoll(app, TITLE)).toBeUndefined();
    },
    restrictedPoll: async ({ app }) => {
      // Duo Laptop: the Band desk's action item says so (Home is under it).
      const item = actionItem(app, SEED.poll);
      const onDesk = await app.page.getByRole('region', { name: app.t('Band desk') }).isVisible();
      if (!onDesk) await toPolls(app);
      // Desk (Your turn, UX audit 12-15 A-2): nothing to vote, only to lock in.
      if (onDesk) await expect(item).toHaveText(app.t('Lock in'));
      else {
        // Nothing to vote on its row; its sheet says why.
        await expect(pollRow(app, SEED.poll)).not.toHaveAttribute('data-poll-step', 'vote');
        await openPoll(app, SEED.poll);
        await expect(pollSheet(app, SEED.poll)).toContainText(app.t("You're not on this poll's invite list, so you can't vote."));
      }
      await app.check('poll the admin is not invited to');
      if (!onDesk) await closePoll(app, SEED.poll);
    },
    lockedInWithoutAdmin: async ({ app }) => {
      await expect(lockedToast(app)).toBeVisible();
      await expect.poll(async () => (await lockedEvent(app, SEED.poll)).roster.length).toBe(3);
      const { roster } = await lockedEvent(app, SEED.poll);
      expect(roster.map((m) => m.user_id).sort()).toEqual([MARTA, JONAH, LENA].sort());
    },
  },
  events: {
    OPEN_BUILDER: async ({ app }) => {
      await openCreate(app, 'New rehearsal');
      await app.page.getByRole('radio', { name: app.t('Poll availability') }).click();
      await expect(builderTitle(app)).toBeVisible();
      await app.settle();
    },
    BACK: async ({ app }) => {
      await app.page.getByRole('button', { name: app.t('Back'), exact: true }).filter({ visible: true }).first().click();
      await app.settle();
    },
    TYPE_TITLE: ({ app }) => builderTitle(app).fill(TITLE),
    KEEP_EDITING: async ({ app }) => {
      await discardSheet(app).getByRole('button', { name: app.t('Keep editing'), exact: true }).last().click();
      await expect(discardSheet(app)).toBeHidden();
    },
    DISCARD: async ({ app }) => {
      await discardSheet(app).getByRole('button', { name: app.t('Discard'), exact: true }).click();
      await app.settle();
    },
    ADD_SLOTS: async ({ app }) => {
      await app.page.getByRole('button', { name: app.t('Next week'), exact: true }).click();
      await app.page.getByRole('button', { name: app.t('Add selected days to poll') }).click();
      await app.settle();
    },
    PUBLISH: async ({ app }) => {
      await publishBtn(app).click();
      await app.settle();
    },
    MEMBER_VOTES_FAST: async ({ app }) => {
      await app.setRole('member');
      await openPoll(app, TITLE, false);
      await expect(pad(app, 'MON 23')).toBeVisible();
      for (const day of ['MON 23', 'TUE 24', 'MON 23', 'TUE 24', 'MON 23']) await pad(app, day).click();
    },
    LOCK_IN: async (c) => {
      const { app } = c;
      if (app.role === 'admin' && (await app.readDb()).band_members.find((m) => m.user_id === ME)?.role !== 'admin') {
        await app.setRole('admin');
      }
      const title = (await dbPoll(app, TITLE)) ? TITLE : SEED.poll;
      await lockInTopPick(app, title);
    },
    CANCEL_REHEARSAL: async ({ app }) => {
      await openEvent(app, TITLE);
      await eventOption(app, 'Delete this rehearsal');
      await app.page.getByRole('dialog').getByRole('button', { name: app.t('Confirm delete'), exact: true }).click();
      await app.settle();
    },
    DELETE_POLL: async ({ app }) => {
      await openPoll(app, TITLE);
      await app.page.getByRole('button', { name: app.t('Delete poll'), exact: true }).first().click();
      await expect(app.page.getByText(app.t('Delete rehearsal poll?'))).toBeVisible();
      await app.page.getByRole('button', { name: app.t('Delete poll'), exact: true }).last().click();
      await app.settle();
    },
    RESTRICT_INVITEES: async ({ app }) => {
      await app.editDb((db) => {
        const p = db.rehearsal_polls.find((x) => x.id === SEED_POLL)!;
        p.invited_user_ids = [JONAH, MARTA, LENA];
      });
    },
  },
});
