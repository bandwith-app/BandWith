import { followsNow } from '@/lib/followsNow';

/**
 * Live v2 transport (plan part D, direction A): Prev · state · Next. The
 * state button is the one control that changes with the moment; this picks
 * which one it is. Pure: the screen passes what it knows.
 */
export type TransportState =
  /** Leader, a song with a BPM, nothing running: count in, then the song. */
  | { kind: 'play' }
  /** Leader in a rehearsal, the song running: pause it for everyone, there. */
  | { kind: 'pause' }
  /** …and paused: resume from there, or from the top. */
  | { kind: 'paused' }
  /** Leader, a song that can't be counted (no BPM): nothing to start; the band follows the song. */
  | { kind: 'leading' }
  /** Member, following the leader. */
  | { kind: 'following' }
  /** Member, peeking: back to live now (it also goes back by itself). */
  | { kind: 'back'; until: number }
  /** Member, on their own: follow again. */
  | { kind: 'follow' }
  /** Member, no leader on the channel or linked: waiting, Prev / Next move them. */
  | { kind: 'alone' }
  /** Member with no signal here, nor the leader over Bluetooth: nothing is followed until it is back (Prev / Next move them). */
  | { kind: 'cut' }
  /** Nobody leads, and this phone may: take the lead, for the band to follow it. */
  | { kind: 'take' }
  /** Who leads, or the stage manager: this song counts or plays, and Stop has its own place beside. */
  | { kind: 'going'; counting: boolean }
  /** Stage manager: the recording is opening. */
  | { kind: 'loading' }
  /** Stage manager: the song goes on and this device lost its sound (a call, a weak signal): bring it back. */
  | { kind: 'silent'; weak: boolean; going: boolean }
  /** …and just back: only says so, a finger may still be there. */
  | { kind: 'inSync' }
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
  /** Rehearsals: the song can be paused and resumed from there (a gig: only stopped). */
  canPause?: boolean;
  /** The playhead is paused on this song. */
  paused?: boolean;
  /** The song played to its end: nothing left to pause. */
  ended?: boolean;
  /** …and it was the last one, with nothing still sounding: nothing to stop either. Leaving is on the end's own card. */
  finished?: boolean;
  /** The song is over by its own line and nothing of it (recording, backing track, click) still sounds. */
  over?: boolean;
  /** A leader is on the channel or linked over Bluetooth (useStageLive). Unknown: as if it were. */
  leaderHere?: boolean;
  /** This phone has no signal, nor the leader over Bluetooth: the leader's moves don't arrive. */
  cut?: boolean;
  /** This phone may take the lead, and nobody has led for a while (useStageLive). */
  leadOpen?: boolean;
}

export function transportState(s: TransportInput): TransportState {
  if (!s.live) return { kind: 'none' };
  if (s.isLeader) {
    if (s.playing && s.canPause && !s.counting && !s.ended) return { kind: 'pause' };
    if (s.finished && !s.counting) return { kind: 'leading' };
    if (s.over && !s.counting) return s.canPlay ? { kind: 'play' } : { kind: 'leading' };
    if (s.counting || s.playing) return { kind: 'going', counting: s.counting };
    if (s.paused && s.canPause) return { kind: 'paused' };
    return s.canPlay ? { kind: 'play' } : { kind: 'leading' };
  }
  if (s.followMode === 'peeking' && s.peekUntil) return { kind: 'back', until: s.peekUntil };
  if (s.leadOpen) return { kind: 'take' };
  const own = s.followMode ? s.followMode === 'own' : !s.following;
  if (own) return { kind: 'follow' };
  const now = followsNow({ leads: false, cut: s.cut, leaderHere: s.leaderHere });
  return { kind: now === 'cut' ? 'cut' : now === 'waiting' ? 'alone' : 'following' };
}

export interface RegiaTransportInput {
  /** The song looked at is the one in the player (never while another is cued). */
  here: boolean;
  status: 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error' | (string & {});
  silenced: boolean;
  comeback?: string | null;
  justBack: boolean;
  /** The band's playhead runs on this song. */
  synced: boolean;
  /** Rehearsals: this song can be paused for everyone, or is. */
  canPause: boolean;
  paused: boolean;
  counting?: boolean;
  /** As Live's `over`. */
  over?: boolean;
}

/** The same bar for the stage manager (its own screen and Live while this device plays): Live's states, and the player's own. Stop is never the main button: it has its place beside it. */
export function regiaTransport(s: RegiaTransportInput): TransportState {
  if (s.here && s.justBack) return { kind: 'inSync' };
  if (s.here && s.status === 'loading') return { kind: 'loading' };
  if (s.here && s.silenced) return { kind: 'silent', weak: s.comeback === 'weak', going: s.comeback === 'going' };
  if (s.paused) return { kind: 'paused' };
  if (s.synced && !s.over) return s.canPause && !s.counting ? { kind: 'pause' } : { kind: 'going', counting: !!s.counting };
  if (s.here && s.status === 'playing') return { kind: 'pause' };
  return { kind: 'play' };
}
