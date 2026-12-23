import { describe, expect, it } from 'vitest';
import { eventSpotPlace, FIND_SUB, type EventSpotState } from '../EventSpots';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ userId: `u-${i + 1}`, status: 'confirmed' }));
const phone: EventSpotState = { me: 'u-1', isAdmin: true, tabs: false, members: people(8), canFindSub: true, confirmPayout: false };
const at = (ask: Parameters<typeof eventSpotPlace>[0], over: Partial<EventSpotState> = {}) => eventSpotPlace(ask, { ...phone, ...over });

describe('eventSpotPlace: what to open before the spot is on screen', () => {
  it('a phone: the page itself for what is on it', () => {
    for (const kind of ['todo', 'answer', 'details', 'notes', 'sessionNotes', 'readiness', 'setlist', 'fee', 'lineup'] as const) expect(at({ kind })).toEqual({});
    expect(at({ kind: 'rider' })).toEqual({ rider: true });
  });

  it('a tablet: the tab it is in', () => {
    const tabs = { tabs: true };
    expect(at({ kind: 'todo', id: 't-1' }, tabs)).toEqual({ tab: 'overview' });
    expect(at({ kind: 'setlist' }, tabs)).toEqual({ tab: 'setlist' });
    expect(at({ kind: 'rider' }, tabs)).toEqual({ tab: 'rider' });
    expect(at({ kind: 'payout', id: 'u-2' }, tabs)).toEqual({ tab: 'money' });
    // Members have no Money tab.
    expect(at({ kind: 'payout', id: 'u-1' }, { tabs: true, isAdmin: false })).toEqual({ sheet: 'fee' });
  });

  it("someone's answer: the sheet when the card doesn't show them, or Find a sub is there", () => {
    expect(at({ kind: 'lineup', id: 'u-3' })).toEqual({});
    expect(at({ kind: 'lineup', id: 'u-7' })).toEqual({ sheet: 'lineup' });
    const saidNo = people(3).map((m) => (m.userId === 'u-3' ? { ...m, status: 'declined' } : m));
    expect(at({ kind: 'lineup', id: 'u-3' }, { members: saidNo })).toEqual({ sheet: 'lineup' });
    expect(at({ kind: 'lineup', id: 'u-3' }, { members: saidNo, canFindSub: false })).toEqual({});
    expect(at({ kind: 'lineup', id: 'u-3' }, { members: null })).toBeNull();
    expect(at({ kind: 'sub', id: 'r-1' })).toEqual({ sheet: 'lineup' });
  });

  it('a fee notice: my payout when it waits for my Received', () => {
    expect(at({ kind: 'fee' }, { isAdmin: false, confirmPayout: true, tabs: true })).toEqual({ sheet: 'fee' });
    expect(at({ kind: 'fee' }, { confirmPayout: true, tabs: true })).toEqual({ tab: 'money' });
    expect(at({ kind: 'fee' }, { members: null })).toBeNull();
  });

  it('Find a sub: straight to it for who said no; the lineup when it can’t be done', () => {
    const ask = { kind: 'lineup', id: 'u-3', parts: [FIND_SUB] } as const;
    const saidNo = people(3).map((m) => (m.userId === 'u-3' ? { ...m, status: 'declined' } : m));
    expect(at({ ...ask, parts: [...ask.parts] }, { members: saidNo })).toMatchObject({ findSub: 'u-3' });
    expect(at({ ...ask, parts: [...ask.parts] }, { members: saidNo, canFindSub: false })?.findSub).toBeUndefined();
    // They said yes in the meantime.
    expect(at({ ...ask, parts: [...ask.parts] })?.findSub).toBeUndefined();
  });
});
