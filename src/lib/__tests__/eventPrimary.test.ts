import { describe, expect, it } from 'vitest';
import { computeReadiness, type ReadinessKey } from '@/lib/readiness';
import { eventPhase, eventPrimary, type EventPrimaryInput } from '@/lib/eventPrimary';

const readiness = computeReadiness({
  timeSet: true,
  venueSet: true,
  lineup: [{ status: 'confirmed' }, { status: 'confirmed' }],
  setlistSongs: 0,
  rider: null,
  contract: { signed: true },
  tasks: [],
});

const base: EventPrimaryInput = {
  past: false,
  liveDay: false,
  canStage: true,
  isAdmin: true,
  bandGig: true,
  readiness,
  openable: new Set<ReadinessKey>(['setlist', 'rider', 'lineup', 'contract']),
  owed: [],
  answerPending: false,
};

describe('eventPrimary: the bottom button follows the date', () => {
  it('phase: after wins over the day, the day over before', () => {
    expect(eventPhase(true, false)).toBe('after');
    expect(eventPhase(false, true)).toBe('day');
    expect(eventPhase(false, false)).toBe('before');
  });

  it('before the gig, admins: what is missing, opening the most urgent', () => {
    expect(eventPrimary(base)).toEqual({ kind: 'complete', missing: ['setlist', 'rider'], more: 0, open: 'setlist' });
  });

  it('names two and counts the rest', () => {
    const r = computeReadiness({
      timeSet: true, venueSet: true, lineup: [{ status: 'pending' }], setlistSongs: 0, rider: null, contract: null, tasks: [],
    });
    const p = eventPrimary({ ...base, readiness: r });
    // The most urgent (lineup) opens, so it is named first.
    expect(p).toEqual({ kind: 'complete', missing: ['lineup', 'setlist'], more: 2, open: 'lineup' });
  });

  it('only offers what the page can open', () => {
    expect(eventPrimary({ ...base, openable: new Set<ReadinessKey>(['rider']) })).toEqual({
      kind: 'complete', missing: ['rider'], more: 0, open: 'rider',
    });
    expect(eventPrimary({ ...base, openable: new Set() })).toBeNull();
  });

  it('a rehearsal today with no songs: Pick songs for whoever can, Live for the others; an answer still comes first', () => {
    const today = { ...base, liveDay: true, bandGig: false };
    expect(eventPrimary({ ...today, pickSongs: true })).toEqual({ kind: 'pickSongs' });
    expect(eventPrimary({ ...today, isAdmin: false })).toEqual({ kind: 'live' });
    expect(eventPrimary({ ...today, pickSongs: true, answerPending: true })).toBeNull();
    expect(eventPrimary({ ...today, pickSongs: true, canStage: false })).toEqual({ kind: 'pickSongs' });
    expect(eventPrimary({ ...today, pickSongs: true, liveDay: false })).toBeNull();
  });

  it('before, a member on the gig: their own to-dos, then the songs; never what only an admin can do', () => {
    const member = { ...base, isAdmin: false };
    expect(eventPrimary({ ...member, mine: { todos: 2, songs: 11 } })).toEqual({ kind: 'todos', count: 2 });
    expect(eventPrimary({ ...member, mine: { todos: 0, songs: 11 } })).toEqual({ kind: 'songs' });
    expect(eventPrimary({ ...member, mine: { todos: 0, songs: 0 } })).toBeNull();
    expect(eventPrimary({ ...member, answerPending: true, mine: { todos: 2, songs: 11 } })).toBeNull();
  });

  it('before: nothing for members, nothing once ready, nothing while loading', () => {
    expect(eventPrimary({ ...base, isAdmin: false })).toBeNull();
    expect(eventPrimary({ ...base, readiness: null })).toBeNull();
    const ready = computeReadiness({
      timeSet: true, venueSet: true, lineup: [{ status: 'confirmed' }], setlistSongs: 3, rider: { version: 1, sent: true }, tasks: [],
    });
    expect(eventPrimary({ ...base, readiness: ready })).toBeNull();
  });

  it('on the day: Live, for everyone who can open Stage', () => {
    expect(eventPrimary({ ...base, liveDay: true })).toEqual({ kind: 'live' });
    expect(eventPrimary({ ...base, liveDay: true, isAdmin: false, bandGig: false })).toEqual({ kind: 'live' });
    expect(eventPrimary({ ...base, liveDay: true, canStage: false })).toBeNull();
  });

  it('after the gig, admins: Mark as sent with what is owed', () => {
    const owed = [{ fee: 450 }, { fee: 450 }, { fee: 450 }];
    expect(eventPrimary({ ...base, past: true, owed })).toEqual({ kind: 'pay', amount: 1350, count: 3 });
    expect(eventPrimary({ ...base, past: true, owed: [] })).toBeNull();
    expect(eventPrimary({ ...base, past: true, owed, isAdmin: false })).toBeNull();
    expect(eventPrimary({ ...base, past: true, owed, bandGig: false })).toBeNull();
  });

  it('played, nobody owed, the client has not paid: that is next, for admins only', () => {
    expect(eventPrimary({ ...base, past: true, clientOwes: true })).toEqual({ kind: 'clientPay' });
    expect(eventPrimary({ ...base, past: true, clientOwes: true, owed: [{ fee: 450 }] })).toMatchObject({ kind: 'pay' });
    expect(eventPrimary({ ...base, past: true, clientOwes: true, isAdmin: false })).toBeNull();
    expect(eventPrimary({ ...base, past: false, clientOwes: true })).toMatchObject({ kind: 'complete' });
  });

  it('an answer still to give takes the bottom instead', () => {
    expect(eventPrimary({ ...base, liveDay: true, answerPending: true })).toBeNull();
  });
});
