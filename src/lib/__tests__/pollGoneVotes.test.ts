/** Fourth walk U1: a poll said "3 of 3 answered" with the votes of two people who had left. */
import { describe, expect, it, vi } from 'vitest';

const db: Record<string, Record<string, unknown>[]> = vi.hoisted(() => ({})) as never;
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const eq: [string, unknown][] = [];
    let single = false;
    const rows = () => (db[table] ?? []).filter((r) => eq.every(([k, v]) => r[k] === v));
    const q: Record<string, unknown> = {
      then: (ok: (x: unknown) => unknown) => Promise.resolve({ data: single ? rows()[0] ?? null : rows(), count: rows().length, error: null }).then(ok),
    };
    for (const m of ['select', 'order', 'in', 'not', 'limit']) q[m] = () => q;
    q.eq = (k: string, v: unknown) => { eq.push([k, v]); return q; };
    q.single = q.maybeSingle = () => { single = true; return q; };
    return q;
  };
  return { supabase: { from, rpc: async () => ({ data: [], error: null }) } };
});

import { getRehearsalPolls, pollAnsweredCount } from '@/lib/services/rehearsalPolls';

describe('votes of people no longer in the band', () => {
  it('count nowhere: answered, the dates, "none work", the people asked', async () => {
    Object.assign(db, {
      rehearsal_polls: [{ id: 'p', band_id: 'b', status: 'polling', title: 'x', created_by: 'me', invited_user_ids: ['me', 'sam', 'marta', 'jonah'] }],
      rehearsal_poll_options: [{ id: 'o', poll_id: 'p', proposed_date: '2030-01-06' }],
      rehearsal_poll_votes: [{ id: 1, poll_id: 'p', option_id: 'o', user_id: 'marta' }, { id: 2, poll_id: 'p', option_id: 'o', user_id: 'lena' }],
      rehearsal_poll_unavailable: [{ poll_id: 'p', user_id: 'jonah' }],
      // The read asks for the active ones only (is_active not false): who left is not in it.
      band_members: [{ band_id: 'b', user_id: 'me' }, { band_id: 'b', user_id: 'sam' }, { band_id: 'b', user_id: 'lena' }],
      profiles: [],
    });
    const { data } = await getRehearsalPolls('b', 'me', true);
    const p = data![0];
    expect(p.options![0].vote_count).toBe(1);
    expect(p.options![0].votes!.map((v) => v.user_id)).toEqual(['lena']);
    expect(p.unavailable).toEqual([]);
    expect(pollAnsweredCount(p)).toBe(1);
    expect(p.total_members_count).toBe(2);
    expect(p.invited_user_ids).toEqual(['me', 'sam', 'marta', 'jonah']);
  });
});
