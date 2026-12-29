import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/**
 * Review of Dec 26: what a module keeps in memory of a person or a band goes with the account. A signs
 * out, B signs in on the same device and the page is not reloaded: B never reads what A had. Invented
 * people and songs (New York).
 */
const net = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, wait: null as Promise<void> | null, down: false, asked: [] as string[], files: [] as string[] }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const op of ['select', 'eq', 'in', 'order', 'limit', 'maybeSingle', 'single']) q[op] = () => q;
    q.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => {
      net.asked.push(table);
      const answer = net.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: net.tables[table] ?? [], error: null };
      return (net.wait ?? Promise.resolve()).then(() => answer).then(ok, no);
    };
    return q;
  };
  const auth = { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }) };
  const storage = { from: () => ({ download: (path: string) => { net.files.push(path); return Promise.resolve({ data: { arrayBuffer: async () => new TextEncoder().encode('<score-partwise version="4.0"><part-list/></score-partwise>').buffer }, error: null }); } }) };
  return { isDemoMode: false, supabase: { from, rpc: async () => ({ data: null, error: null }), auth, storage }, getSafeUser: async () => ({ data: { user: null } }), getSessionOfflineSafe: async () => ({ session: null, offline: false }) };
});
const signals = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/services/quoteSignals', () => ({ getQuoteSignals: signals.get }));
const pricing = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/lib/services/pricing', async (orig) => ({ ...(await orig<object>()), getBandPricing: pricing.get }));

import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { readLayerAhead, usePersonalLayer } from '../services/personalLayer';
import { useQuoteSignals } from '@/app/components/quotes/useQuoteSignals';
import { nameOldCustomLines } from '../services/quotes';
import { resetScores, scoreText } from '../score/store';

const toB = () => act(() => { setDeviceAccount(null); setDeviceAccount('B'); });
const mine = { id: 'n1', song_id: 's1', anchor: { type: 'song' }, body: 'Breathe before the bridge' };

beforeEach(() => {
  Object.assign(net, { tables: { song_personal_notes: [mine] }, wait: null, down: false, asked: [], files: [] });
  localStorage.clear();
  __resetDeviceAccount();
  setDeviceAccount('A');
});
afterEach(() => {
  cleanup();
  resetScores();
  __resetDeviceAccount();
});

it('my notes read before the song opens are there for me from the start', async () => {
  await readLayerAhead('s1');
  expect(renderHook(() => usePersonalLayer('s1')).result.current.notes).toEqual([mine]);
});

it('A’s notes read ahead: B opens the same song and sees none, with signal or without', async () => {
  await readLayerAhead('s1');
  toB();
  net.down = true;
  const { result } = renderHook(() => usePersonalLayer('s1'));
  expect(result.current.notes).toEqual([]);
  await waitFor(() => expect(net.asked.filter((x) => x === 'song_personal_notes')).toHaveLength(2));
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(result.current.notes).toEqual([]);
});

it('A’s notes that arrive once B is in are not kept for B', async () => {
  let answer = () => {};
  net.wait = new Promise((r) => { answer = r; });
  const read = readLayerAhead('s1');
  toB();
  answer();
  await read;
  net.wait = new Promise(() => {});
  expect(renderHook(() => usePersonalLayer('s1')).result.current.notes).toEqual([]);
});

it('the song open as the account changes: A’s notes on their way are not put on it', async () => {
  let answer = () => {};
  net.wait = new Promise((r) => { answer = r; });
  const { result } = renderHook(() => usePersonalLayer('s1'));
  toB();
  await act(async () => { answer(); await new Promise((r) => setTimeout(r, 20)); });
  expect(result.current.notes).toEqual([]);
});

const quotes = [{ id: 'q1', status: 'SENT' }] as never;
it('where A’s quotes stand is not on B’s list, late answers too', async () => {
  signals.get.mockResolvedValue({ q1: { toldAt: 'x' } });
  const a = renderHook(() => useQuoteSignals('b1', quotes, 0));
  await waitFor(() => expect(a.result.current.signals).toEqual({ q1: { toldAt: 'x' } }));
  a.unmount();
  expect(renderHook(() => useQuoteSignals('b1', quotes, 0)).result.current.signals).toEqual({ q1: { toldAt: 'x' } });
  cleanup();
  let late: (v: unknown) => void = () => {};
  signals.get.mockReturnValue(new Promise((r) => { late = r; }));
  renderHook(() => useQuoteSignals('b1', quotes, 0));
  toB();
  await act(async () => late({ q1: { toldAt: 'late' } }));
  cleanup();
  signals.get.mockReturnValue(new Promise(() => {}));
  expect(renderHook(() => useQuoteSignals('b1', quotes, 0)).result.current.signals).toBeNull();
});

it('a band’s price list and its scores are read again as B', async () => {
  pricing.get.mockResolvedValue({ custom_services: [{ id: 'l1', name: 'Uplights', description: 'Eight lights' }] });
  const rows = () => [{ band_id: 'b1', custom_items: [{ id: 'l1', description: 'Eight lights' }] }] as never[];
  await nameOldCustomLines(rows());
  await nameOldCustomLines(rows());
  expect(pricing.get).toHaveBeenCalledTimes(1);
  await scoreText(null, 'b1/s1/a.musicxml').catch(() => undefined);
  await scoreText(null, 'b1/s1/a.musicxml').catch(() => undefined);
  expect(net.files).toHaveLength(1);
  toB();
  await nameOldCustomLines(rows());
  expect(pricing.get).toHaveBeenCalledTimes(2);
  await scoreText(null, 'b1/s1/a.musicxml').catch(() => undefined);
  expect(net.files).toHaveLength(2);
});

// The rest are private to their modules: each is emptied where the account changes.
const SOURCES = import.meta.glob(['/src/lib/**/*.ts', '/src/app/**/*.{ts,tsx}'], { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
it.each([
  ['/src/app/components/songs/editor/useWordsBox.tsx', 'clip = null'],
  ['/src/app/views/SetlistManagerView.tsx', 'importTried.clear()'],
  ['/src/app/components/dashboard/EventDetail.tsx', 'fullPackAt.clear()'],
  ['/src/app/components/dashboard/StageCountIn.tsx', 'chosen.clear()'],
  ['/src/lib/services/songSuggestions.ts', 'unkeptIds.clear()'],
  ['/src/lib/services/quickAddSong.ts', 'addingNow.clear()'],
  ['/src/lib/services/finishQuoteSend.ts', 'running = null'],
  ['/src/lib/songPage/score.ts', 'cache.clear()'],
])('%s: %s as the account leaves', (file, empties) => {
  const heard = [...SOURCES[file].matchAll(/^onDeviceAccountLeaves\(([\s\S]*?)^\}\);$/gm)].map((m) => m[1]).join('\n');
  expect(heard).toContain(empties);
});
