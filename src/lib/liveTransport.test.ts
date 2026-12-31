import { describe, expect, it } from 'vitest';
import { transportState, type TransportInput } from './liveTransport';

const base: TransportInput = { live: true, isLeader: false, followMode: 'following', following: true, counting: false, playing: false, canPlay: false };

describe('live v2 transport: the state button (plan part D)', () => {
  it('leader: Play before, Stop while counting or playing, nothing to start without a BPM', () => {
    expect(transportState({ ...base, isLeader: true, canPlay: true })).toEqual({ kind: 'play' });
    expect(transportState({ ...base, isLeader: true, canPlay: true, counting: true })).toEqual({ kind: 'going', counting: true });
    expect(transportState({ ...base, isLeader: true, playing: true })).toEqual({ kind: 'going', counting: false });
    expect(transportState({ ...base, isLeader: true })).toEqual({ kind: 'leading' });
  });

  it('the last song played out: nothing to stop, unless a new count starts', () => {
    const lead = { ...base, isLeader: true, canPlay: true, playing: true };
    expect(transportState({ ...lead, finished: true })).toEqual({ kind: 'leading' });
    expect(transportState({ ...lead, finished: true, counting: true })).toEqual({ kind: 'going', counting: true });
  });

  it('a song over by its own line is over: Play again, not "Playing"', () => {
    const lead = { ...base, isLeader: true, canPlay: true, playing: true, ended: true };
    expect(transportState({ ...lead, over: true })).toEqual({ kind: 'play' });
    expect(transportState({ ...lead, over: true, canPause: true })).toEqual({ kind: 'play' });
    // A count already on its way wins, and ended with something still sounding stays as it is.
    expect(transportState({ ...lead, over: true, counting: true })).toEqual({ kind: 'going', counting: true });
    expect(transportState(lead)).toEqual({ kind: 'going', counting: false });
  });

  it('member: Following, Back now while peeking, Follow when on their own', () => {
    expect(transportState(base)).toEqual({ kind: 'following' });
    expect(transportState({ ...base, followMode: 'peeking', peekUntil: 9_000, following: false })).toEqual({ kind: 'back', until: 9_000 });
    expect(transportState({ ...base, followMode: 'own', following: false })).toEqual({ kind: 'follow' });
    // Without the v2 follow modes: the plain switch.
    expect(transportState({ ...base, followMode: undefined, following: false })).toEqual({ kind: 'follow' });
  });

  it('a member never gets Play or Stop, even while the band plays', () => {
    expect(transportState({ ...base, playing: true, counting: true, canPlay: true }).kind).toBe('following');
  });

  // 12-14 store capture: offline with no leader, "Following" stayed on.
  it('member with no leader on the channel or linked: no "Following", they move on their own', () => {
    expect(transportState({ ...base, leaderHere: false })).toEqual({ kind: 'alone' });
    // This phone's own signal is gone: nothing is followed, whatever it knew of the leader. On their own, they still are.
    expect(transportState({ ...base, leaderHere: true, cut: true })).toEqual({ kind: 'cut' });
    expect(transportState({ ...base, leaderHere: false, cut: true })).toEqual({ kind: 'cut' });
    expect(transportState({ ...base, followMode: 'own', cut: true })).toEqual({ kind: 'follow' });
    // Still on their own by choice, or peeking when the leader went: as before.
    expect(transportState({ ...base, leaderHere: false, followMode: 'own', following: false })).toEqual({ kind: 'follow' });
    // Nobody leads, and this phone can: that is the thing to do, on their own too (E7).
    expect(transportState({ ...base, leaderHere: false, leadOpen: true })).toEqual({ kind: 'take' });
    expect(transportState({ ...base, leaderHere: false, leadOpen: true, followMode: 'own', following: false })).toEqual({ kind: 'take' });
    expect(transportState({ ...base, leaderHere: false, followMode: 'peeking', peekUntil: 9_000, following: false })).toEqual({ kind: 'back', until: 9_000 });
    // Not known (older callers): Following, as before.
    expect(transportState(base)).toEqual({ kind: 'following' });
    // The leader is never alone.
    expect(transportState({ ...base, isLeader: true, leaderHere: false, canPlay: true })).toEqual({ kind: 'play' });
  });

  it('leader in a rehearsal: Pause while playing, paused after; a count-in and a gig as before', () => {
    const lead = { ...base, isLeader: true, canPlay: true, canPause: true };
    expect(transportState({ ...lead, playing: true })).toEqual({ kind: 'pause' });
    expect(transportState({ ...lead, paused: true })).toEqual({ kind: 'paused' });
    expect(transportState({ ...lead, playing: true, counting: true })).toEqual({ kind: 'going', counting: true });
    expect(transportState({ ...lead, playing: true, ended: true })).toEqual({ kind: 'going', counting: false });
    expect(transportState({ ...lead, canPause: false, playing: true })).toEqual({ kind: 'going', counting: false });
    expect(transportState({ ...lead, isLeader: false, playing: true, paused: true }).kind).toBe('following');
  });

  it('no live link: no state button', () => {
    expect(transportState({ ...base, live: false })).toEqual({ kind: 'none' });
  });
});
