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
  /** One of mine by that name was there before. */
  there: false,
  /** 'lost': done, and its answer never came. 'no': refused. */
  answer: 'ok' as 'ok' | 'lost' | 'no' | 'none',
  asked: 0,
  online: true,
  slow: 0,
  fail: null as null | ((table: string) => boolean),
}));
vi.mock('@/lib/supabase', () => {
  const later = () => new Promise((go) => setTimeout(go, srv.slow));
  const from = (name: string) => {
    const eq: Record<string, unknown> = {};
    let write: Row[] | null = null;
    let among: [string, unknown[]] | null = null;
    const run = async () => {
      const read = structuredClone((srv.tables[name] ??= []).filter((r) => Object.entries(eq).every(([k, v]) => r[k] === v) && (!among || among[1].includes(r[among[0]]))));
      await later();
      if (srv.fail?.(name)) return { data: null, error: { message: 'TypeError: Failed to fetch' } };
      if (write) for (const w of write) srv.tables[name] = [...srv.tables[name].filter((r) => r.id !== w.id), { created_at: '2026-12-26T20:00:00Z', ...w }];
      return { data: write ? null : read, error: null };
    };
    const q: Record<string, unknown> = {};
    for (const k of ['select', 'order', 'range', 'limit']) q[k] = () => q;
    q.eq = (k: string, v: unknown) => ((eq[k] = v), q);
    q.in = (k: string, v: unknown[]) => ((among = [k, v]), q);
    q.upsert = (rows: Row[]) => ((write = rows), q);
    q.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no);
    return q;
  };
  const songs = ['band', 'band2'];
  const rpc = async (fn: string, args: { p_song_ids?: string[] | null } = {}) => {
    if (fn === 'bw_my_song_links') return { data: structuredClone(srv.tables.links), error: null };
    srv.asked++;
    if (srv.answer === 'no') return { data: null, error: { code: '42501', message: 'Not your band' } };
    if (srv.answer === 'none') return { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } };
    const now = '2026-12-26T21:00:00.5+00:00';
    let added = 0;
    const asked = args.p_song_ids ?? songs;
    for (const from of asked) {
      if (srv.tables.links.some((l) => l.source_song_id === from)) continue;
      const mine = from === 'band' ? 'mine' : 'mine2';
      const had = srv.there && from === 'band';
      srv.tables.songs.push({ id: mine, song_id: '', created_at: had ? '2026-11-01T10:00:00+00:00' : now });
      srv.tables.links.push({ id: `l-${from}`, song_id: mine, band_id: 'vs', source_song_id: from, base: {}, song: null, created_at: now });
      if (had) continue;
      added++;
      for (const name of ['song_personal_marks', 'song_personal_notes'])
        for (const r of (srv.tables[name] ??= []).filter((x) => x.song_id === from)) srv.tables[name].push({ ...r, id: `copy-${r.id}`, song_id: mine });
    }
    await later();
    if (srv.answer === 'lost') return { data: null, error: { code: '', message: 'TypeError: request timed out (write)' } };
    return { data: { added, there: asked.length - added, setlist_id: null }, error: null };
  };
  const auth = { getSession: async () => ({ data: { session: { user: { id: 'marta' } } } }), getUser: async () => ({ data: { user: { id: 'marta' } } }) };
  return { supabase: { from, rpc, auth }, isDemoMode: false, getSessionOfflineSafe: async () => ({ session: { user: { id: 'marta' } } }) };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', () => ({ showAppToast: toast }));
vi.mock('@/lib/offline/networkState', async (o) => ({ ...(await o<object>()), getIsNetworkOnline: () => srv.online }));
vi.mock('@/lib/services/songs', async (o) => ({ ...(await o<object>()), getSong: async (id: string) => ({ data: { id, band_id: 'me', title: 'River Lamps', count_in_bars: 1 }, error: null }) }));

import { useKeyInSet } from '@/app/components/ui/Transpose';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { __resetMyMarks, marksOf, readMyMarks, writeMarks } from '@/lib/songPage/myMarks';
import type { PencilMark } from '@/lib/songPage/pencil';
import { usePersonalLayer } from '@/lib/services/personalLayer';
import { bringSongs, MY_SONGS_CHANGED } from '@/lib/services/mySongs';
import type { Song } from '@/lib/services/songs';
import { makeMyVersion } from '../SongVersions';

const BAND = { id: 'band', band_id: 'vs', title: 'River Lamps' } as Song;
const breath = { a: 'the river keeps|0|1', k: 'breath' } as PencilMark;
const circle = { a: 'i walk it home|0|3', k: 'circle' } as PencilMark;
const kinds = (id: string) => marksOf(id).map((m) => m.k).sort();

beforeEach(async () => {
  localStorage.clear();
  srv.there = false;
  srv.answer = 'ok';
  srv.asked = 0;
  srv.online = true;
  toast.mockClear();
  srv.slow = 0;
  srv.fail = null;
  srv.tables = {
    songs: [],
    links: [],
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

const keyOf = (id: string) => localStorage.getItem(`bw-transpose:${id}`);

describe('it can’t be made', () => {
  const said = async () => (await makeMyVersion(BAND)).error;

  it('no signal: said, and nothing is asked', async () => {
    srv.online = false;
    expect(await said()).toBe('You’re offline. Try again when you have signal.');
    expect([srv.asked, srv.tables.links.length, toast.mock.calls.length]).toEqual([0, 0, 0]);
  });

  it('no answer, or no longer in the band: said, and nothing is made', async () => {
    srv.answer = 'none';
    expect(await said()).toBe('Couldn’t make your version. Check your connection and try again.');
    srv.answer = 'no';
    expect(await said()).toBe('You’re no longer in this band');
    expect([srv.tables.links.length, toast.mock.calls.length]).toEqual([0, 0]);
  });

  it('only the answer is lost: it is made, and opens whole', async () => {
    srv.answer = 'lost';
    localStorage.setItem('bw-transpose:band', '2');
    expect(await makeMyVersion(BAND)).toMatchObject({ song: { id: 'mine' }, error: null });
    expect(kinds('mine')).toEqual(['breath']);
    expect(keyOf('mine')).toBe('2');
  });
});

describe('songs brought from a band', () => {
  it('a setlist: my marks and my keys are there when it ends, and the lists hear of it after', async () => {
    srv.slow = 20;
    localStorage.setItem('bw-transpose:band', '2');
    localStorage.setItem('bw-transpose:band2', '-1');
    const heard: unknown[] = [];
    const on = () => heard.push([kinds('mine'), keyOf('mine')]);
    window.addEventListener(MY_SONGS_CHANGED, on);
    await bringSongs('vs', { setlistId: 'sl' });
    window.removeEventListener(MY_SONGS_CHANGED, on);
    expect(heard).toEqual([[['breath'], '2']]);
    expect(keyOf('mine2')).toBe('-1');
  });

  it('one I had by that name keeps its key, and so does one taken before; the new one has mine', async () => {
    srv.there = true;
    localStorage.setItem('bw-transpose:band', '2');
    localStorage.setItem('bw-transpose:band2', '-1');
    await bringSongs('vs', { setlistId: 'sl' });
    expect([keyOf('mine'), keyOf('mine2')]).toEqual([null, '-1']);
    localStorage.removeItem('bw-transpose:mine2');
    await bringSongs('vs', { setlistId: 'sl' }, structuredClone(srv.tables.links) as never);
    expect(keyOf('mine2')).toBeNull();
  });
});
