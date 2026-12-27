// Dec 23 (partner: "setlists don't open offline"): a band whose setlists hold more than 1,000 songs in
// all got one page of them, so no setlist was kept with its songs on the phone.
import { expect, it, vi } from 'vitest';

const LISTS = Array.from({ length: 26 }, (_, i) => ({ id: `l${i}`, band_id: 'b', name: `Set ${i}`, song_count: 0 }));
const ROWS = LISTS.flatMap((l) => Array.from({ length: 50 }, (_, i) => ({ id: `${l.id}-${String(i).padStart(2, '0')}`, setlist_id: l.id, song_id: `s${i}`, position: i + 1, set_number: 1, song: { duration_seconds: 60 } as { duration_seconds: number } | null })));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let range: [number, number] = [0, 999];
      const q: Record<string, unknown> = {};
      for (const k of ['select', 'eq', 'order', 'in', 'limit']) q[k] = () => q;
      q.range = (a: number, b: number) => ((range = [a, b]), q);
      // At most 1,000 rows an answer, whatever is asked, like the server.
      q.then = (yes: (v: unknown) => unknown) => Promise.resolve({ data: table === 'setlists' ? LISTS : ROWS.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)), error: null }).then(yes);
      return q;
    },
  },
}));
import { getSetlists } from '../songs';

it('every setlist comes with all its songs, however many the band has', async () => {
  const { data } = await getSetlists('b', { withRows: true });
  expect(data).toHaveLength(26);
  for (const l of data as unknown as { rows?: unknown[]; song_count: number }[]) {
    expect(l.rows).toHaveLength(50);
    expect(l.song_count).toBe(50);
  }
});

it('a song this account can’t read (null) isn’t counted, as it isn’t on the setlist’s page', async () => {
  ROWS[3].song = null;
  const { data } = await getSetlists('b', { withRows: true });
  const first = (data as unknown as { rows?: unknown[]; song_count: number; total_duration_seconds: number; lengths: Record<string, number> }[])[0];
  expect(first).toMatchObject({ song_count: 49, total_duration_seconds: 49 * 60 });
  expect(first.lengths.s3).toBeUndefined();
  expect(first.lengths.s4).toBe(60);
  ROWS[3].song = { duration_seconds: 60 };
});
