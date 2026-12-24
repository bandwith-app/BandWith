/** The arithmetic of the guides and of the setlist maker, shared by the page (its tables) and the calculators in the browser. */

/** Songs that fit: every song takes its own length plus the gap after it. Minutes in, whole songs out. */
export const songsIn = (minutes: number, song: number, gap: number) =>
  song + gap > 0 && minutes > 0 ? Math.floor(minutes / (song + gap) + 1e-9) : 0;

/** Seconds from the first note to the last: the songs, and the gap between one and the next (none after the last). */
export const running = (lengths: number[], gap: number) =>
  lengths.reduce((n, x) => n + x, 0) + gap * Math.max(0, lengths.length - 1);

/** Minutes of music in a night: the booked time less the breaks. */
export const playing = (total: number, breaks: number, each: number) => Math.max(0, total - breaks * each);

/** One song spare for every ten, and never fewer than two. */
export const spares = (songs: number) => (songs > 0 ? Math.max(2, Math.ceil(songs / 10)) : 0);

export type Split = { fee: number; costs: number; sub: number; fund: number; players: number; leader: number; gear: number };
export type Shares = { pot: number; player: number; leader: number; gear: number; fund: number; over: number };

/**
 * One gig's money: the fee, less the costs, less the sub's fixed fee, less the
 * band fund (a percentage of what is left), split in shares. Every member has
 * one share; the leader and the one who brings the PA may have more.
 * Everyone's amount is rounded down to the dollar; `over` is what stays, cents included.
 */
export function split(s: Split): Shares {
  const left = Math.max(0, s.fee - s.costs - s.sub);
  const fund = Math.round((left * s.fund) / 100);
  const pot = left - fund;
  const n = Math.max(1, s.players);
  const one = pot / (n + s.leader + s.gear);
  const player = Math.floor(one + 1e-9);
  const leader = Math.floor(one * (1 + s.leader) + 1e-9);
  const gear = Math.floor(one * (1 + s.gear) + 1e-9);
  // The leader and the owner of the PA are two people, when there are two.
  const both = n === 1 ? Math.floor(pot + 1e-9) : leader + gear + player * (n - 2);
  return { pot, player: n === 1 ? both : player, leader: n === 1 ? both : leader, gear: n === 1 ? both : gear, fund, over: Math.round((pot - both) * 100) / 100 };
}
