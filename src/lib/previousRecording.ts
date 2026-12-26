/**
 * A recording its band replaced, whose new one doesn't come: the previous one, saved on this device, plays instead.
 * The person always knows, and why (the app's player, the song's page, Stage).
 *
 * - offline: no internet, and the new one isn't here yet.
 * - slow: its link doesn't answer in time.
 * - refused: its link answered with no recording that can play (private, gone, not audio).
 */
export type PreviousWhy = 'offline' | 'slow' | 'refused';

/** What a link gets, its signed address and the first sound together, before the previous recording plays. */
export const LINK_MS = 4_000;
/** With no previous recording here: how long nothing may come before it is said, with Try again. */
export const GIVE_UP_MS = 10_000;
