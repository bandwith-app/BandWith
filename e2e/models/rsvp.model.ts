import { defineLifecycle } from './lifecycle.ts';

/**
 * (a) RSVP: a member answers a band gig or a rehearsal.
 *
 * From the code:
 * - Gigs: a pending invite shows "Your RSVP · Are you in?" with ACCEPT /
 *   DECLINE (EventDetail.tsx showRsvpCard). Once going, the member gets
 *   Options → Drop out of this gig → "Drop out?" Confirm drop / Cancel (EventDetail.tsx, U2.2 part 2).
 * - Rehearsals: RsvpChoiceCard, always shown to invited members, I'm in /
 *   I can't; answered, it shrinks to "I'm in" + Change (RsvpChoiceCard.tsx).
 * - An answer saved as "maybe" by an older version asks for I'm in / I can't:
 *   "Your answer was Maybe. Can you say yes or no now?" (RsvpChoiceCard.tsx,
 *   EventDetail.tsx showGigMaybeRsvp for gigs).
 * - A yes keeps the event open on the answer (case 77, Dec 20 feedback): "You're in" (gig) or
 *   "You're going" (rehearsal), "Your answer · I\'m in" with Change. A no closes it: "You dropped
 *   out of this event." (AuthenticatedApp.tsx handleEventAccept / handleEventDecline).
 * - A member who declined no longer sees the event (src/lib/eventVisibility.ts:
 *   "band events where the user is a member: only those they are on and
 *   haven't declined").
 * - Past events have no answer controls (every RSVP card needs !isPast).
 * - Academy: together.ts "RSVP" and basics.ts (member view).
 */
export const rsvpGig = defineLifecycle({
  id: 'rsvp-gig',
  title: 'RSVP (gig)',
  summary: 'A member answers a band gig invitation, changes the answer, and a past gig is read-only.',
  role: 'member',
  initial: 'start',
  states: {
    start: {
      see: 'Nothing open yet: the first event seeds the demo data and opens the app.',
      on: { INVITED: 'invited', OLD_MAYBE: 'maybePrompt', ALREADY_GOING: 'goingOpen', PAST_GIG: 'past' },
    },
    invited: {
      see: '"Your RSVP · Are you in?" with I\'m in and I can\'t, and no Maybe.',
      source: 'EventDetail.tsx showRsvpCard',
      on: { ACCEPT: 'going', DECLINE: 'out' },
    },
    maybePrompt: {
      see: '"Your answer was Maybe. Can you say yes or no now?" with I\'m in and I can\'t, neither chosen, no Maybe.',
      source: 'EventDetail.tsx showGigMaybeRsvp; RsvpChoiceCard.tsx',
      on: { GOING: 'going', CANT: 'out' },
    },
    going: {
      see: 'The gig stays open with "You\'re in" and "Your answer · I\'m in", and the answer is saved as confirmed.',
      source: 'AuthenticatedApp.tsx handleEventAccept',
      on: { REOPEN: 'goingOpen' },
    },
    goingOpen: {
      see: 'No I\'m in / I\'m in any more: EVENT CHAT, and Drop out in Options.',
      source: 'EventDetail.tsx member view (accepted gig)',
      on: { DROP_OUT: 'dropPrompt' },
    },
    dropPrompt: {
      see: '"Drop out?" with Confirm drop and Cancel.',
      on: { CONFIRM_DROP: 'out', KEEP: 'goingOpen' },
    },
    out: {
      see: 'The gig closes with "You can\'t make it. The band\'s admins will be told." and Undo, stays in the member\'s calendar as a quiet row ("You can\'t make it"), and ten seconds later the answer is saved as declined and the admins are told.',
      source: 'AuthenticatedApp.tsx handleEventDecline and sendDecline; lib/rowAnswer.ts; lib/declinedDates.ts',
      on: { CHANGE_MIND: 'backIn' },
    },
    backIn: {
      see: 'The row says "You\'re in" with Undo, then takes its color back; the answer is saved as confirmed.',
      source: 'AuthenticatedApp.tsx changeMind; EventsView.tsx renderDeclined',
    },
    past: {
      see: 'A past gig with an unanswered invite: no I\'m in / I can\'t, only VIEW SETLIST and EVENT CHAT.',
      source: 'EventDetail.tsx isPast branches',
    },
  },
  events: {
    INVITED: { do: 'The member\'s answer to "Hudson Valley Wedding" is pending; open it from the calendar.' },
    OLD_MAYBE: { do: 'The member\'s answer to "Hudson Valley Wedding" is a legacy "maybe"; open it.' },
    ALREADY_GOING: { do: 'The member already said yes to "Hudson Valley Wedding"; open it.' },
    PAST_GIG: { do: 'The member\'s answer to the past "Uptown Fest Opening" is pending; open it.' },
    ACCEPT: { do: 'Tap I\'m in.' },
    DECLINE: { do: 'Tap I can\'t.' },
    GOING: { do: 'Tap I\'m in.' },
    CANT: { do: 'Tap I can\'t.' },
    REOPEN: { do: 'Open the gig again from the calendar.' },
    DROP_OUT: { do: 'Options → Drop out of this gig.' },
    CONFIRM_DROP: { do: 'Tap Confirm drop.' },
    KEEP: { do: 'Tap Cancel on "Drop out?".' },
    CHANGE_MIND: { do: 'In the calendar, tap "I can make it" on the quiet row.' },
  },
  wide: [],
  knownBugs: [],
});

export const rsvpRehearsal = defineLifecycle({
  id: 'rsvp-rehearsal',
  title: 'RSVP (rehearsal)',
  summary: 'A member answers a rehearsal, changes the answer, and a past rehearsal is read-only.',
  role: 'member',
  initial: 'start',
  states: {
    start: {
      see: 'Nothing open yet: the first event seeds the demo data and opens the app.',
      on: { INVITED: 'invited', OLD_MAYBE: 'maybePrompt', EVERY_WEEK: 'inEveryWeek', PAST_REHEARSAL: 'past' },
    },
    invited: {
      see: '"Your RSVP · Are you coming?" with I\'m in and I can\'t (neither chosen), the "Answer by" line, no Maybe.',
      source: 'RsvpChoiceCard.tsx; EventDetail.tsx showRehearsalRsvp',
      on: { GOING: 'going', CANT: 'out' },
    },
    maybePrompt: {
      see: '"Your answer was Maybe. Can you say yes or no now?" with I\'m in and I can\'t, neither chosen, no Maybe.',
      source: 'RsvpChoiceCard.tsx',
      on: { GOING: 'going', CANT: 'out' },
    },
    going: {
      see: 'The rehearsal stays open with "You\'re going" and "Your answer · I\'m in", and the answer is saved as confirmed.',
      source: 'AuthenticatedApp.tsx handleEventAccept',
      on: { REOPEN: 'goingOpen' },
    },
    goingOpen: {
      see: 'The RSVP is one line: "Your answer · I\'m in" with Change.',
      source: 'RsvpChoiceCard.tsx (answered)',
      on: { CHANGE: 'changing' },
    },
    changing: {
      see: 'I\'m in (chosen) and I can\'t again.',
      source: 'RsvpChoiceCard.tsx (editing)',
      on: { SAME_ANSWER: 'changing', CANT: 'out' },
    },
    out: {
      see: 'The rehearsal closes with "You can\'t make it. The band\'s admins will be told." and Undo, stays in the member\'s calendar as a quiet row ("You can\'t make it"), and ten seconds later the answer is saved as declined and the admins are told.',
      source: 'AuthenticatedApp.tsx handleEventDecline and sendDecline; lib/rowAnswer.ts; lib/declinedDates.ts',
      on: { CHANGE_MIND: 'backIn' },
    },
    backIn: {
      see: 'The row says "You\'re in" with Undo, then takes its color back; the answer is saved as confirmed.',
      source: 'AuthenticatedApp.tsx changeMind; EventsView.tsx renderDeclined',
    },
    inEveryWeek: {
      see: 'A rehearsal that repeats, on its next date: "You\'re in" with Change.',
      source: 'EventDetail.tsx heroAnswer',
      on: { CANT_ASKED: 'whichDates' },
    },
    whichDates: {
      see: '"Which dates can\'t you make?" with "Only {date}" first and "All dates".',
      source: 'WhichDatesSheet.tsx; AuthenticatedApp.tsx nightToAsk',
      on: { ONLY_THIS_DATE: 'outOneNight', ALL_DATES: 'out' },
    },
    outOneNight: {
      see: 'The page stays open with "You can\'t make {date}" and "I can make it"; ten seconds later that date is saved as declined (355) and the admins are told once. The answer for the other dates is still confirmed.',
      source: 'AuthenticatedApp.tsx answerNight; lib/oneNight.ts; migration 355 bw_answer_night',
      on: { CAN_AFTER_ALL: 'inEveryWeek' },
    },
    past: {
      see: 'A past rehearsal with an unanswered invite: no I\'m in / I can\'t.',
      source: 'EventDetail.tsx showRehearsalRsvp needs !isPast',
    },
  },
  events: {
    INVITED: { do: 'The member\'s answer to "Weekly rehearsal" is pending; open it from the calendar.' },
    OLD_MAYBE: { do: 'The member\'s answer to "Weekly rehearsal" is a legacy "maybe"; open it.' },
    EVERY_WEEK: { do: '"Weekly rehearsal" repeats every week and the member is in; open it from the calendar.' },
    CANT_ASKED: { do: 'Options → Drop out of this rehearsal (or Change → I can\'t).' },
    ONLY_THIS_DATE: { do: 'Tap "Only {date}".' },
    ALL_DATES: { do: 'Tap "All dates".' },
    CAN_AFTER_ALL: { do: 'Tap "I can make it" on the page.' },
    PAST_REHEARSAL: { do: '"Weekly rehearsal" was two days ago and the member never answered; open it.' },
    GOING: { do: 'Tap I\'m in.' },
    CANT: { do: 'Tap I can\'t.' },
    REOPEN: { do: 'Open the rehearsal again from the calendar.' },
    CHANGE: { do: 'Tap Change.' },
    CHANGE_MIND: { do: 'In the calendar, tap "I can make it" on the quiet row.' },
    SAME_ANSWER: { do: 'Tap I\'m in (already the answer): nothing is saved again.' },
  },
  wide: ['INVITED GOING REOPEN CHANGE CANT'],
  knownBugs: [],
});
