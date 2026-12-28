import { beforeEach, describe, expect, it, vi } from 'vitest';

const band = vi.hoisted(() => ({ row: { gig_not_needed: {} } as Record<string, unknown> | null, writes: [] as unknown[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => (band.row ? { data: band.row, error: null } : { data: null, error: { code: '42703' } }) }) }),
      update: (v: Record<string, unknown>) => ({ eq: async () => (band.writes.push(v), band.row ? (Object.assign(band.row, v), { error: null }) : { error: { code: '42703' } }) }),
    }),
  },
}));

import { knownNotNeeded, neededByNewKind, rememberNotNeeded, syncGigNeeds } from '../gigNeeds';
import { editPageRow } from '../editPageRow';

beforeEach(() => {
  localStorage.clear();
  band.row = { gig_not_needed: {} };
  band.writes = [];
});

// 364: a new gig starts from its kind, and from what the band changed for that kind.
describe('what the next gig starts with', () => {
  // The walk: a private party pays, so its contract is asked for; no rider in somebody's living room.
  it('a private party asks for the contract only', () => {
    expect(knownNotNeeded('b1', 'private')).toEqual(['rider']);
  });

  it('a phone that never read the band’s choices does not put back what another admin changed', async () => {
    band.row = { gig_not_needed: { club: [] } };
    // This phone knows the app's start only: it turns the contract on, and says nothing of the rider.
    rememberNotNeeded('b1', 'club', ['rider']);
    await vi.waitFor(() => expect(band.writes).toHaveLength(1));
    expect(band.row!.gig_not_needed).toEqual({ club: [] });
    expect(knownNotNeeded('b1', 'club')).toEqual([]);
  });

  it('a wedding, a corporate event and a festival ask for both; the others for neither', () => {
    for (const k of ['wedding', 'corporate', 'festival']) expect(knownNotNeeded('b1', k), k).toEqual([]);
    for (const k of ['club', 'pub', 'other', 'gig', null]) expect(knownNotNeeded('b1', k), String(k)).toEqual(['rider', 'contract']);
  });

  it('a change is for that kind only, saved for the band; the same again writes nothing', async () => {
    rememberNotNeeded('b1', 'club', ['rider']);
    await vi.waitFor(() => expect(band.writes).toEqual([{ gig_not_needed: { club: ['rider'] } }]));
    expect(knownNotNeeded('b1', 'club')).toEqual(['rider']);
    expect(knownNotNeeded('b1', 'pub')).toEqual(['rider', 'contract']);
    expect(knownNotNeeded('b2', 'club')).toEqual(['rider', 'contract']);
    rememberNotNeeded('b1', 'club', ['rider']);
    expect(band.writes).toHaveLength(1);
  });

  it('with no signal it stays here and is sent later, over what another admin chose for other kinds', async () => {
    band.row = null;
    rememberNotNeeded('b1', 'club', []);
    expect(await syncGigNeeds('b1')).toBe(false);
    expect(knownNotNeeded('b1', 'club')).toEqual([]);
    band.row = { gig_not_needed: { pub: ['contract'] } };
    expect(await syncGigNeeds('b1')).toBe(true);
    expect(band.row.gig_not_needed).toEqual({ pub: ['contract'], club: [] });
    expect(knownNotNeeded('b1', 'pub')).toEqual(['contract']);
  });

  it('a list kept by an older app is not a choice', () => {
    localStorage.setItem('bw_gig_needs_b1', '["rider"]');
    expect(knownNotNeeded('b1', 'club')).toEqual(['rider', 'contract']);
  });
});

describe('the kind changed on the gig’s page', () => {
  it('now a wedding: both are asked for; the setlist left out stays out', () => {
    expect(neededByNewKind('b1', 'gig', 'wedding', ['setlist', 'rider', 'contract'])).toEqual(['setlist']);
  });
  it('nobody chose, chosen by hand, or nothing more to ask: as it is', () => {
    expect(neededByNewKind('b1', 'gig', 'wedding', undefined)).toBeNull();
    expect(neededByNewKind('b1', 'gig', 'wedding', ['rider'])).toBeNull();
    expect(neededByNewKind('b1', 'wedding', 'club', [])).toBeNull();
    expect(neededByNewKind('b1', 'club', 'pub', ['rider', 'contract'])).toBeNull();
  });
});

describe('what the gig’s row says', () => {
  const row = (data: Record<string, unknown>, o: Record<string, unknown> = {}) =>
    editPageRow({ details: { title: 'Friday at Harbor Bar', date: '2027-01-22', time: '20:00' }, ...data }, { bandId: 'b1', editing: null, rehearsal: false, ...o } as any);
  it('a new gig says it, "everything needed" included; one with no choice says nothing', () => {
    expect(row({ notNeeded: ['rider'] })).toMatchObject({ not_needed: ['rider'] });
    expect(row({ notNeeded: [] })).toMatchObject({ not_needed: [] });
    expect(row({})).not.toHaveProperty('not_needed');
  });
  it('never a rehearsal, and never an edit (that is on the gig’s own page)', () => {
    expect(row({ title: 'Rehearsal', notNeeded: ['rider'] }, { rehearsal: true })).not.toHaveProperty('not_needed');
    expect(row({ notNeeded: ['rider'] }, { editing: { eventId: 'e1' } })).not.toHaveProperty('not_needed');
  });
});
