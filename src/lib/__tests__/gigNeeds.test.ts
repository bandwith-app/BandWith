import { beforeEach, describe, expect, it, vi } from 'vitest';

const q = vi.hoisted(() => ({ calls: [] as unknown[][], answer: { data: [] as unknown, error: null as unknown } }));
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'select', 'eq', 'neq', 'not', 'order']) chain[m] = (...a: unknown[]) => (q.calls.push([m, ...a]), chain);
  chain.limit = async (...a: unknown[]) => (q.calls.push(['limit', ...a]), q.answer);
  return { supabase: chain };
});

import { knownNotNeeded, lastNotNeeded, rememberNotNeeded } from '../gigNeeds';
import { editPageRow } from '../editPageRow';

beforeEach(() => {
  localStorage.clear();
  q.calls = [];
});

// 307: a new gig starts from the band's last gig with a choice.
describe('what the next gig starts with', () => {
  it('the rider and the contract carry over; a setlist left out was about that gig', async () => {
    q.answer = { data: [{ not_needed: ['setlist', 'contract', 'rider'] }], error: null };
    expect(await lastNotNeeded('b1')).toEqual(['rider', 'contract']);
    expect(knownNotNeeded('b1')).toEqual(['rider', 'contract']);
    expect(knownNotNeeded('b2')).toEqual([]);
    expect(q.calls).toContainEqual(['eq', 'band_id', 'b1']);
    expect(q.calls).toContainEqual(['neq', 'event_type', 'rehearsal']);
  });

  it('no gig with a choice yet: everything is asked', async () => {
    q.answer = { data: [], error: null };
    rememberNotNeeded('b1', ['rider']);
    expect(await lastNotNeeded('b1')).toEqual([]);
    expect(knownNotNeeded('b1')).toEqual([]);
  });

  it('unreadable (no signal, an older database): null, and what this phone knew stays', async () => {
    rememberNotNeeded('b1', ['rider']);
    q.answer = { data: null, error: { code: '42703' } };
    expect(await lastNotNeeded('b1')).toBeNull();
    expect(knownNotNeeded('b1')).toEqual(['rider']);
    localStorage.setItem('bw_gig_needs_b1', '{broken');
    expect(knownNotNeeded('b1')).toEqual([]);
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
