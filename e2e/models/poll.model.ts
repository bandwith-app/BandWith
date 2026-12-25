import { defineLifecycle } from './lifecycle.ts';

/**
 * (c) Availability poll: an admin builds and publishes a poll, members vote,
 * the admin locks in a date and the rehearsal is created, or cancels.
 *
 * From the code:
 * - Builder (src/app/components/rehearsal/RehearsalPollModal.tsx): Back goes
 *   back to the rehearsal wizard and takes the title, place, notes and the
 *   first date along (owner L1, Dec 15: rehearsal ↔ poll is one flow). It asks
 *   "Discard this poll?" (Keep editing / Discard) only when something can't
 *   come along: more than one date, a room cost, or members left out.
 *   Publish needs at least one slot: added with "Add selected days to poll",
 *   or the days picked when none was added (an empty title publishes with
 *   the suggested one). Publishing toasts "Rehearsal availability poll published to band!".
 * - Votes (src/lib/pollVoteSync.ts, setPollVote): each tap sets the vote to
 *   the pad's new state, so fast taps end on the last one.
 * - Lock in (src/lib/services/rehearsalPolls.ts finalizePollIntoRehearsal):
 *   creates the rehearsal, sets the poll to confirmed; the roster is the
 *   invited members (098: invited_user_ids, empty = everyone). The admin who
 *   locks it in is added only when invited (the publisher always is) or when
 *   they voted.
 * - Cancel: "Delete poll" → "Delete rehearsal poll?" → Delete poll
 *   (RehearsalPollCard.tsx, deletePoll); a locked-in rehearsal is cancelled
 *   by deleting it from its detail.
 * - Academy: together.ts "Find a date with a poll".
 */
export const poll = defineLifecycle({
  id: 'poll',
  title: 'Availability poll',
  summary: 'Build (Back keeps the title; discard / keep editing with dates) → publish → member votes → lock in → rehearsal, or cancel.',
  role: 'admin',
  initial: 'home',
  states: {
    home: {
      see: 'Home with the seeded poll "Extra rehearsal next week".',
      on: { OPEN_BUILDER: 'builderEmpty', RESTRICT_INVITEES: 'restrictedPoll' },
    },
    builderEmpty: {
      see: '"Availability poll" with its default title (nothing typed); Publish poll offers the days picked (phone) or stays off with no slot (tablet).',
      on: { BACK: 'wizard', TYPE_TITLE: 'builderTyped' },
    },
    builderTyped: {
      see: 'The builder with the typed title.',
      on: { BACK: 'wizardKeepsTitle', ADD_SLOTS: 'builderReady' },
    },
    wizardKeepsTitle: {
      see: 'The rehearsal wizard with the poll\'s title in its title field, no "Discard this poll?" and no poll saved.',
      source: 'RehearsalPollModal.tsx toWizard / carryOut (owner L1)',
    },
    discardPrompt: {
      see: '"Discard this poll?" with Keep editing and Discard (4 dates would be lost).',
      source: 'RehearsalPollModal.tsx leave(), losesTyping',
      on: { KEEP_EDITING: 'builderReady', DISCARD: 'wizard' },
    },
    wizard: {
      see: 'The rehearsal wizard\'s first step, no "Discard this poll?" and no poll saved.',
    },
    builderReady: {
      see: '"Candidate slots · 4" (Mon–Thu next week) and Publish poll enabled.',
      on: { PUBLISH: 'published', BACK: 'discardPrompt' },
    },
    published: {
      see: '"Rehearsal availability poll published to band!"; the Calendar lists the poll, "0 of 5 answered"; the database has it as polling with everyone invited.',
      on: { MEMBER_VOTES_FAST: 'voted', DELETE_POLL: 'pollDeleted' },
    },
    voted: {
      see: 'As a member, after taps Mon, Tue, Mon, Tue, Mon: Mon pressed, Tue not, and the database keeps only the Mon vote.',
      source: 'pollVoteSync.ts',
      on: { LOCK_IN: 'lockedIn' },
    },
    lockedIn: {
      see: '"Rehearsal scheduled and added to the calendar!"; the rehearsal is on the calendar; the admin (publisher, so invited) is on its roster as confirmed; the poll is confirmed.',
      source: 'rehearsalPolls.ts finalizePollIntoRehearsal',
      on: { CANCEL_REHEARSAL: 'rehearsalCancelled' },
    },
    rehearsalCancelled: {
      see: 'The rehearsal is gone from the calendar and the database.',
    },
    pollDeleted: {
      see: '"Rehearsal poll deleted."; the poll leaves Home and the database.',
    },
    restrictedPoll: {
      see: 'The seeded poll asks only Jonah, Marta and Lena: the admin\'s row offers no vote and its sheet says they are not on the invite list.',
      source: '098 invited_user_ids; RehearsalPollCard.tsx',
      on: { LOCK_IN: 'lockedInWithoutAdmin' },
    },
    lockedInWithoutAdmin: {
      see: 'The rehearsal is created with Jonah, Marta and Lena; the admin, not invited and no vote, is not on its roster.',
      source: 'rehearsalPolls.ts finalizePollIntoRehearsal (adminVoted)',
    },
  },
  events: {
    OPEN_BUILDER: { do: 'Create → New rehearsal → Poll availability.' },
    BACK: { do: 'Tap the builder\'s Back.' },
    TYPE_TITLE: { do: 'Type a poll title.' },
    KEEP_EDITING: { do: 'Tap Keep editing.' },
    DISCARD: { do: 'Tap Discard.' },
    ADD_SLOTS: { do: 'Next week, then Add selected days to poll.' },
    PUBLISH: { do: 'Tap Publish poll.' },
    MEMBER_VOTES_FAST: { do: 'As a member, tap Mon, Tue, Mon, Tue, Mon on the poll in quick succession.' },
    LOCK_IN: { do: 'As the admin: Open the poll → Lock in on the top pick → Confirm rehearsal.' },
    CANCEL_REHEARSAL: { do: 'Open the new rehearsal and delete it.' },
    DELETE_POLL: { do: 'Open the poll → Delete poll → Delete poll.' },
    RESTRICT_INVITEES: { do: 'The seeded poll invites Jonah, Marta and Lena only (not the admin).' },
  },
  wide: ['RESTRICT_INVITEES LOCK_IN'],
  knownBugs: [],
});
