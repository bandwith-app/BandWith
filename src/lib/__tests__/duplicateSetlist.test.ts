import { describe, expect, it, vi } from 'vitest';

// Walk D10: next week's set is nearly this week's. Made-up ids and songs.
const sent = vi.hoisted(() => ({ setlist: null as Record<string, unknown> | null, rows: null as Record<string, unknown>[] | null }));

vi.mock('@/lib/supabase', () => {
  const chain = (result: unknown) => {
    const q: any = { select: () => q, eq: () => q, order: () => q, single: async () => result, then: (r: any) => Promise.resolve(result).then(r) };
    return q;
  };
  return {
    isDemoMode: false,
    getSafeUser: async () => ({ data: { user: { id: 'me' } }, error: null }),
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }), getSession: async () => ({ data: { session: { user: { id: 'me' } } }, error: null }) },
      from: (table: string) =>
        table === 'setlists'
          ? {
              ...chain({ data: { id: 'set-1', band_id: 'band-1', name: 'Saturday', is_template: false, song_count: 2, created_by: 'other', created_at: 'x', updated_at: 'y' }, error: null }),
              insert: (row: Record<string, unknown>) => {
                sent.setlist = row;
                return chain({ data: { ...row, id: 'set-2' }, error: null });
              },
            }
          : {
              ...chain({
                data: [
                  { id: 'r1', setlist_id: 'set-1', song_id: 'b', position: 0, set_number: 1, notes: 'count it', key: 'Am', vocal_parts: null, created_at: 'x', song: { id: 'b' } },
                  { id: 'r2', setlist_id: 'set-1', song_id: 'a', position: 1, set_number: 2, notes: null, key: null, start_cue: { type: 'count' }, created_at: 'x', song: { id: 'a' } },
                ],
                error: null,
              }),
              insert: async (rows: Record<string, unknown>[]) => {
                sent.rows = rows;
                return { error: null };
              },
            },
    },
  };
});

import { duplicateSetlist } from '../services/songs';

describe('Duplicate setlist', () => {
  it('copies the songs in order and sets, with what each has there, into a setlist of its own', async () => {
    const { data, error } = await duplicateSetlist('set-1', 'Saturday (copy)');
    expect(error).toBeNull();
    expect(data?.id).toBe('set-2');
    expect(sent.setlist).toEqual({ band_id: 'band-1', name: 'Saturday (copy)', is_template: false, created_by: 'me', song_count: 2 });
    expect(sent.rows).toEqual([
      { setlist_id: 'set-2', song_id: 'b', position: 0, set_number: 1, notes: 'count it', key: 'Am' },
      { setlist_id: 'set-2', song_id: 'a', position: 1, set_number: 2, start_cue: { type: 'count' } },
    ]);
  });
});
