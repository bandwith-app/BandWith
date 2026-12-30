/**
 * Case 244 (12-20 feedback, L-C5): in Live I move a song and tap Exit at once;
 * the server answers "someone else changed the setlist". My order vanished
 * with no message and no "not saved" entry. Now it stays among the changes
 * that weren't saved, for me to choose: Use my order, or Keep theirs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    channel: () => {
      const ch = {
        on: () => ch,
        subscribe(cb: (s: string) => void) {
          cb('SUBSCRIBED');
          return ch;
        },
        track: async () => {},
        send: async () => {},
      };
      return ch;
    },
    removeChannel: async () => {},
  },
}));
const bleStub = vi.hoisted(() => ({ status: 'connected', publish: () => {}, burst: () => {}, clock: null, followers: 0, fix: () => {} }));
vi.mock('../useStageBle', () => ({ useStageBle: () => bleStub }));
const conflict = () => Object.assign(new Error('The setlist changed meanwhile.'), { code: 'BW_SETLIST_CONFLICT' });
vi.mock('@/lib/services/songs', () => ({ saveStageOrder: vi.fn(async () => ({ error: conflict() })) }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u-admin' }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: async () => {} }));
// A conflict is a refusal for good: never kept to send later.
vi.mock('@/lib/services/liveOutboxApi', () => ({ keepOrderOffline: vi.fn(async () => false) }));

import { useStageLive } from '../useStageLive';
import { saveStageOrder } from '@/lib/services/songs';
import { readRefusedLiveOps } from '@/lib/liveOutbox';

const SONGS = [
  { id: 'row-1', songId: 'song-1', setNumber: 1 },
  { id: 'row-2', songId: 'song-2', setNumber: 1 },
  { id: 'row-3', songId: 'song-3', setNumber: 1 },
];

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('useStageLive: my new order meets a setlist someone else changed (case 244)', () => {
  it('moved, then Exit at once: the order is kept among the changes not saved, saying someone changed the setlist', async () => {
    const live = renderHook((p: { open: boolean }) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: p.open, isLeader: true }), {
      initialProps: { open: true },
    });
    act(() => live.result.current.move(0, 2));
    live.rerender({ open: false });
    await waitFor(() => expect(saveStageOrder).toHaveBeenCalled());
    await waitFor(() => expect(readRefusedLiveOps('u-admin')).toHaveLength(1));
    const [kept] = readRefusedLiveOps('u-admin');
    expect(kept).toMatchObject({ kind: 'order', setlistId: 'list-1', eventId: 'gig-1', reason: 'changed' });
    expect((kept as { rows: { id: string }[] }).rows.map((r) => r.id)).toEqual(['row-2', 'row-3', 'row-1']);
  });

  it('staying in Live: "Not saved" as before, and the order is kept the same way', async () => {
    const live = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader: true }));
    act(() => live.result.current.move(0, 2));
    await waitFor(() => expect(live.result.current.saveState).toBe('error'), { timeout: 3000 });
    expect(readRefusedLiveOps('u-admin')).toHaveLength(1);
    expect(readRefusedLiveOps('u-admin')[0]).toMatchObject({ kind: 'order', reason: 'changed' });
  });

  it('any other refusal (not allowed): nothing kept, as before', async () => {
    vi.mocked(saveStageOrder).mockResolvedValueOnce({ error: Object.assign(new Error('permission denied'), { code: '42501' }) });
    const live = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader: true }));
    act(() => live.result.current.move(0, 2));
    await waitFor(() => expect(live.result.current.saveState).toBe('error'), { timeout: 3000 });
    expect(readRefusedLiveOps('u-admin')).toEqual([]);
  });

  // Final audit M7: no signal and the device full, then Exit: nothing else would say it.
  it('Exit, and the order is neither sent nor kept: it says so', async () => {
    const said: string[] = [];
    const onToast = (e: Event) => said.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', onToast);
    vi.mocked(saveStageOrder).mockResolvedValueOnce({ error: new TypeError('Failed to fetch') as never });
    const live = renderHook((p: { open: boolean }) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: p.open, isLeader: true }), {
      initialProps: { open: true },
    });
    act(() => live.result.current.move(0, 2));
    live.rerender({ open: false });
    await waitFor(() => expect(said).toEqual(['Couldn’t save your order. Try again.']));
    window.removeEventListener('bw:toast', onToast);
  });
});

// 366: a one-song set and one spare swapped in Live: the order says which is which, or the server guesses wrong.
describe('useStageLive: a live order names the sets it is cut in (366)', () => {
  it('the name and the Spares stay with their places', async () => {
    const songs = [
      { id: 'row-1', songId: 'song-1', setNumber: 1, setName: 'Warm-up' },
      { id: 'row-2', songId: 'song-2', setNumber: 2, spare: true },
    ];
    vi.mocked(saveStageOrder).mockResolvedValueOnce({ error: null });
    const live = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs, open: true, isLeader: true }));
    act(() => live.result.current.move(0, 1));
    await waitFor(() => expect(saveStageOrder).toHaveBeenCalled(), { timeout: 3000 });
    expect(vi.mocked(saveStageOrder).mock.calls[0][1]).toMatchObject([
      { id: 'row-2', set_number: 1, set_name: 'Warm-up', spare: false },
      { id: 'row-1', set_number: 2, set_name: null, spare: true },
    ]);
  });

  it('and the order says what it was made on, names and Spares too', async () => {
    const songs = [
      { id: 'row-1', songId: 'song-1', setNumber: 1, setName: 'Warm-up' },
      { id: 'row-2', songId: 'song-2', setNumber: 2, spare: true },
    ];
    const live = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs, open: true, isLeader: true }));
    act(() => live.result.current.move(0, 1));
    await waitFor(() => expect(readRefusedLiveOps('u-admin')).toHaveLength(1), { timeout: 3000 });
    expect((readRefusedLiveOps('u-admin')[0] as { before: unknown }).before).toMatchObject([
      { id: 'row-1', setName: 'Warm-up', spare: false },
      { id: 'row-2', spare: true },
    ]);
  });
});
