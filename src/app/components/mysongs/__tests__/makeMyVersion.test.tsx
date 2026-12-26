/**
 * "Make my version" opens it in the band's place, on the same page: what I wrote on the song, my note and the key
 * I read it in are on it from the first moment, on a slow signal too.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string; song_id: string };
/** The server, as 326 and 334 have it: the copy takes what it has at that moment. */
const srv = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  there: false,
  slow: 0,
  fail: null as null | ((table: string) => boolean),
}));
vi.mock('@/lib/supabase', () => {
  const later = () => new Promise((go) => setTimeout(go, srv.slow));
  const from = (name: string) => {
    const eq: Record<string, unknown> = {};
    let write: Row[] | null = null;
    const run = async () => {
      const read = structuredClone((srv.tables[name] ??= []).filter((r) => Object.entries(eq).every(([k, v]) => r[k] === v)));
      await later();
      if (srv.fail?.(name)) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
      if (write) for (const w of write) srv.tables[name] = [...srv.tables[name].filter((r) => r.id !== w.id), { created_at: '2026-12-26T20:00:00Z', ...w }];
      return { data: write ? null : read, error: null };
    };
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'order', 'range', 'limit']) q[k] = () => q;
    q.eq = (k: string, v: unknown) => ((eq[k] = v), q);
    q.upsert = (rows: Row[]) => ((write = rows), q);
    q.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no);
    return q;
  };
  const rpc = async (fn: string) => {
    if (fn === 'bw_my_song_links') return { data: [{ id: 'l', song_id: 'mine', band_id: 'vs', source_song_id: 'band', base: {}, song: null }], error: null };
    if (!srv.there)
      for (const name of ['song_personal_marks', 'song_personal_notes'])
        for (const r of (srv.tables[name] ??= []).filter((x) => x.song_id === 'band')) srv.tables[name].push({ ...r, id: `copy-${r.id}`, song_id: 'mine' });
    await later();
    return { data: { added: srv.there ? 0 : 1, there: srv.there ? 1 : 0, setlist_id: null }, error: null };
  };
  const auth = { getSession: async () => ({ data: { session: { user: { id: 'marta' } } } }), getUser: async () => ({ data: { user: { id: 'marta' } } }) };
  return { supabase: { from, rpc, auth }, isDemoMode: false, getSessionOfflineSafe: async () => ({ session: { user: { id: 'marta' } } }) };
});
vi.mock('@/lib/appToast', () => ({ showAppToast: vi.fn() }));
vi.mock('@/lib/services/songs', async (o) => ({ ...(await o<object>()), getSong: async (id: string) => ({ data: { id, band_id: 'me', title: 'River Lamps', count_in_bars: 1 }, error: null }) }));

import { useKeyInSet } from '@/app/components/ui/Transpose';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { __resetMyMarks, marksOf, readMyMarks, writeMarks } from '@/lib/songPage/myMarks';
import type { PencilMark } from '@/lib/songPage/pencil';
import { usePersonalLayer } from '@/lib/services/personalLayer';
import type { Song } from '@/lib/services/songs';
import { makeMyVersion } from '../SongVersions';

const BAND = { id: 'band', band_id: 'vs', title: 'River Lamps' } as Song;
const breath = { a: 'the river keeps|0|1', k: 'breath' } as PencilMark;
const circle = { a: 'i walk it home|0|3', k: 'circle' } as PencilMark;
const kinds = (id: string) => marksOf(id).map((m) => m.k).sort();

beforeEach(async () => {
  localStorage.clear();
  srv.there = false;
  srv.slow = 0;
  srv.fail = null;
  srv.tables = {
    song_personal_marks: [{ id: 'k1', song_id: 'band', user_id: 'marta', mark: breath, created_at: '2026-12-26T19:00:00Z' }],
    song_personal_notes: [{ id: 'n1', song_id: 'band', user_id: 'marta', anchor: { type: 'song' }, body: 'Come in after the drums' }],
  };
  __resetDeviceAccount();
  __resetMyMarks();
  setDeviceAccount('marta');
  await readMyMarks();
});
afterEach(__resetMyMarks);

describe('my version, opened in place', () => {
  it('has my marks when it opens, the one written a moment ago too', async () => {
    writeMarks('band', [...marksOf('band'), circle]);
    const { song } = await makeMyVersion(BAND);
    expect(song?.id).toBe('mine');
    expect(kinds('mine')).toEqual(['breath', 'circle']);
    // The band's keeps its own.
    expect(kinds('band')).toEqual(['breath', 'circle']);
  });

  it('on a slow signal, with a read asked before the copy still on its way', async () => {
    srv.slow = 40;
    void readMyMarks();
    await makeMyVersion(BAND);
    expect(kinds('mine')).toEqual(['breath']);
  });

  it('their read fails once: asked again before it opens', async () => {
    let n = 0;
    srv.fail = (name) => name === 'song_personal_marks' && n++ === 0;
    await makeMyVersion(BAND);
    expect(kinds('mine')).toEqual(['breath']);
  });

  it('has my note at the first drawing, and the key I read it in', async () => {
    localStorage.setItem('bw-transpose:band', '2');
    const { song } = await makeMyVersion(BAND);
    srv.slow = 40;
    const seen: string[][] = [];
    const layer = renderHook(() => {
      const x = usePersonalLayer('mine');
      seen.push(x.notes.map((n) => n.body));
      return x;
    });
    expect(seen[0]).toEqual(['Come in after the drums']);
    await act(() => new Promise((go) => setTimeout(go, 120)));
    expect(layer.result.current.notes).toHaveLength(1);
    expect(seen.every((x) => x.length === 1)).toBe(true);
    const key = renderHook(() => useKeyInSet('mine', 'C'));
    await waitFor(() => expect(key.result.current.mine).toBe(2));
    // The count the band wrote on it comes with the song; the count I chose is for every song on this device.
    expect(song?.count_in_bars).toBe(1);
  });

  it('one I had already keeps the key I read it in', async () => {
    srv.there = true;
    localStorage.setItem('bw-transpose:band', '2');
    await makeMyVersion(BAND);
    expect(localStorage.getItem('bw-transpose:mine')).toBeNull();
  });
});
