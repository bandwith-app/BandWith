import { describe, expect, it } from 'vitest';
import { transportState, type TransportInput } from './liveTransport';

const base: TransportInput = { live: true, isLeader: false, followMode: 'following', following: true, counting: false, playing: false, canPlay: false };

describe('live v2 transport: the state button (plan part D)', () => {
  it('leader: Play before, Stop while counting or playing, nothing to start without a BPM', () => {
    expect(transportState({ ...base, isLeader: true, canPlay: true })).toEqual({ kind: 'play' });
    expect(transportState({ ...base, isLeader: true, canPlay: true, counting: true })).toEqual({ kind: 'stop', counting: true });
    expect(transportState({ ...base, isLeader: true, playing: true })).toEqual({ kind: 'stop', counting: false });
    expect(transportState({ ...base, isLeader: true })).toEqual({ kind: 'leading' });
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

  it('no live link: no state button', () => {
    expect(transportState({ ...base, live: false })).toEqual({ kind: 'none' });
  });
});
