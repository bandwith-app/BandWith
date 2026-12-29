/**
 * The order of Home's "Your turn", in one place: yourTurn() sorts by it and
 * docs/lifecycles/home-order.md is written from it (`pnpm e2e:models:docs`).
 * No imports: plain `node` reads it for that page.
 *
 * First the stage, then the kind, then the nearest date:
 *  - soon: what is about today, then tomorrow, then the day after. A to-do only
 *    when it is for today: due tomorrow, it waits behind a client.
 *  - open: somebody waiting for an answer, or a day to come, in TURN_ORDER's
 *    order: a client who asked is before every to-do; among the to-dos a late
 *    one is before tomorrow's.
 *  - past: about a day gone by, the newest first.
 *  - whenever: for when there is time.
 */
export const HOME_STAGES = ['soon', 'open', 'past', 'whenever'] as const;
export type HomeStage = (typeof HOME_STAGES)[number];

/** 'soon' is today, tomorrow and the day after (48 hours, counted in days as people do). */
export const SOON_DAYS = 2;

/** Order of the kinds: a band's request to a sub (the first yes gets the gig), then the answers others wait on, then to-dos and money, then the rest. A quote's row goes by what waits (quoteGig, quoteQuestion, …). */
export const TURN_ORDER = [
  'sub', 'untold', 'quoteGig', 'confirmed', 'rsvp', 'hold', 'out', 'quoteQuestion', 'quoteFix', 'received', 'notArrived', 'payout', 'unconfirmed',
  'vote', 'lock', 'proposal', 'todo', 'quoteBalance', 'owing', 'plugIn', 'suggestions', 'seriesEnds', 'lineup', 'residency_end', 'quoteRemind', 'practise',
] as const;
export type TurnSlot = (typeof TURN_ORDER)[number];
