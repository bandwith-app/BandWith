// @vitest-environment jsdom
/** A suggestion sent, its answer lost, in the iPhone's own words: it waits under the same id, so the admins get one. */
import { beforeEach, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({ rows: [] as { id: string }[], error: null as unknown }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({
      insert: (row: { id: string }) => {
        s.rows.push(row);
        const answer = { data: s.error ? null : row, error: s.error };
        return { select: () => ({ single: async () => answer }) };
      },
    }),
  },
}));
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<typeof import('@/lib/sessionUser')>()), sessionUserId: async () => 'u1' }));

import { suggestSongChange } from '../songSuggestions';
import { readLiveOutbox } from '@/lib/liveOutbox';

const input = { bandId: 'b1', songId: 's1', kind: 'note' as const, note: 'Capo 2 on the bridge' };
beforeEach(() => { localStorage.clear(); s.rows = []; });

it.each(['Failed to fetch', 'La connessione di rete è stata persa.'])('%s: kept to send, with the id it was sent with', async (said) => {
  s.error = { message: `TypeError: ${said}`, code: '', details: '', hint: '' };
  expect(await suggestSongChange(input)).toMatchObject({ error: null, queued: true });
  expect(readLiveOutbox('u1')).toMatchObject([{ kind: 'suggestion', id: s.rows[0].id }]);
});

it('refused: said, never kept', async () => {
  s.error = { message: 'new row violates row-level security policy', code: '42501' };
  expect((await suggestSongChange(input)).error).toBeTruthy();
  expect(readLiveOutbox('u1')).toEqual([]);
});
