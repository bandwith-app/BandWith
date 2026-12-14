/**
 * Live v2 transport (plan part D, direction A): Prev · state · Next. The
 * state button is the one control that changes with the moment; this picks
 * which one it is. Pure: the screen passes what it knows.
 */
export type TransportState =
  /** Leader, a song with a BPM, nothing running: count in, then the song. */
  | { kind: 'play' }
  /** Leader, the count-in or the song running: stop it for everyone. */
  | { kind: 'stop'; counting: boolean }
  /** Leader, a song that can't be counted (no BPM): nothing to start; the band follows the song. */
  | { kind: 'leading' }
  /** Member, following the leader. */
  | { kind: 'following' }
  /** Member, peeking: back to live now (it also goes back by itself). */
  | { kind: 'back'; until: number }
  /** Member, on their own: follow again. */
  | { kind: 'follow' }
  /** Member, no leader on the channel or linked (offline, say): waiting, Prev / Next move them. */
  | { kind: 'alone' }
  /** No live link (plain Stage mode). */
  | { kind: 'none' };

export interface TransportInput {
  live: boolean;
  isLeader: boolean;
  followMode?: 'following' | 'peeking' | 'own';
  following: boolean;
  peekUntil?: number | null;
  /** The count-in runs (any phone's). */
  counting: boolean;
  /** The playhead runs on this song. */
  playing: boolean;
  /** The leader can press Play here (a BPM, count-in on). */
  canPlay: boolean;
  /** A leader is on the channel or linked over Bluetooth (useStageLive). Unknown: as if it were. */
  leaderHere?: boolean;
}

export function transportState(s: TransportInput): TransportState {
  if (!s.live) return { kind: 'none' };
  if (s.isLeader) {
    if (s.counting || s.playing) return { kind: 'stop', counting: s.counting };
    return s.canPlay ? { kind: 'play' } : { kind: 'leading' };
  }
  if (s.followMode === 'peeking' && s.peekUntil) return { kind: 'back', until: s.peekUntil };
  const own = s.followMode ? s.followMode === 'own' : !s.following;
  if (own) return { kind: 'follow' };
  return s.leaderHere === false ? { kind: 'alone' } : { kind: 'following' };
}
