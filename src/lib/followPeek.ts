/**
 * Follow with "peek" (live v2, plan docs/plans/live-v2-and-feedback.md §L1).
 *
 * A member is in one of three states:
 * - following: song and position follow the leader;
 * - peeking:   they stepped to another song (Prev / Next, swipe, a setlist
 *              row, a pedal). A countdown runs (8 s, restarted by every new
 *              touch); when it ends the screen goes back to the live song;
 *              With no signal there is no live song to go back to: held, with no
 *              countdown, until there is one again (then the 8 s, from the start);
 * - own:       "Stay here": sticky, until they tap Follow.
 *
 * Pure: the clock is passed in, so the hook and the tests share it.
 */

export type FollowMode = 'following' | 'peeking' | 'own';

export interface FollowPeek {
  mode: FollowMode;
  /** Peeking: when the screen goes back to the live song (ms, the caller's clock). Null: held, with no signal (`hold`). */
  until: number | null;
}

/** How long a peek lasts after the last touch. */
export const PEEK_MS = 8_000;
const MIN_PEEK_MS = 1_000;

export const FOLLOWING: FollowPeek = Object.freeze({ mode: 'following', until: null }) as FollowPeek;
const OWN: FollowPeek = Object.freeze({ mode: 'own', until: null }) as FollowPeek;

const lengthOf = (ms: number) => (Number.isFinite(ms) ? Math.max(MIN_PEEK_MS, ms) : PEEK_MS);

export const isFollowing = (s: FollowPeek) => s.mode === 'following';

/**
 * The member stepped on their own. Following or peeking: a (new) peek.
 * On your own: stays on your own (it never jumps back by surprise).
 */
export function peek(s: FollowPeek, now: number, ms: number = PEEK_MS): FollowPeek {
  if (s.mode === 'own') return s;
  return { mode: 'peeking', until: now + lengthOf(ms) };
}

const HELD: FollowPeek = Object.freeze({ mode: 'peeking', until: null }) as FollowPeek;
export const isHeld = (s: FollowPeek) => s.mode === 'peeking' && s.until === null;

/** A step, or a peek under way, with no signal: the song stays. On your own: as it is. */
export const hold = (s: FollowPeek): FollowPeek => (s.mode === 'own' || isHeld(s) ? s : HELD);

/** Any touch while peeking (scrolling, a tap): the countdown starts again. */
export function touchPeek(s: FollowPeek, now: number, ms: number = PEEK_MS): FollowPeek {
  return s.mode === 'peeking' && s.until !== null ? { mode: 'peeking', until: now + lengthOf(ms) } : s;
}

/** The countdown ended: back to following. Anything else is kept as it is. */
export function expirePeek(s: FollowPeek, now: number): FollowPeek {
  return s.mode === 'peeking' && s.until !== null && now >= s.until ? FOLLOWING : s;
}

/** "Stay here": on your own, no countdown. */
export const stayHere = (_s: FollowPeek): FollowPeek => OWN;

/** "Follow": back to the leader at once. */
export const followAgain = (_s: FollowPeek): FollowPeek => FOLLOWING;

/** Whole seconds left on the ring (rounded up); 0 when not peeking. */
export function peekSecondsLeft(s: FollowPeek, now: number): number {
  if (s.mode !== 'peeking' || s.until === null) return 0;
  return Math.max(0, Math.ceil((s.until - now) / 1000));
}
