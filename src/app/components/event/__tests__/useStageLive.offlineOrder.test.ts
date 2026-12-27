import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

/**
 * A tiny stand-in for the Supabase stage channel: every hook instance is a
 * phone; a broadcast reaches the others (self: false), presence joins are
 * announced.
 */
type Handler = { type: string; event: string; cb: (msg: unknown) => void };
const phones: { key: string; handlers: Handler[] }[] = [];
const bus = {
  send(from: string, event: string, payload: unknown) {
    for (const p of phones) if (p.key !== from) p.handlers.filter((h) => h.type === 'broadcast' && h.event === event).forEach((h) => h.cb({ payload }));
  },
};
vi.mock('@/lib/supabase', () => ({
  supabase: {
    // The clock channel (#283) has no presence key: it gets the topic, and never sees the stage topic's states.
    channel: (topic: string, opts?: { config?: { presence?: { key?: string } } }) => {
      const phone = { key: opts?.config?.presence?.key ?? topic, handlers: [] as Handler[] };
      phones.push(phone);
      const ch = {
        on(type: string, filter: { event: string }, cb: (msg: unknown) => void) {
          phone.handlers.push({ type, event: filter.event, cb });
          return ch;
        },
        subscribe(cb: (s: string) => void) {
          cb('SUBSCRIBED');
          return ch;
        },
        track: async () => {
          for (const p of phones)
            if (p.key !== phone.key) p.handlers.filter((h) => h.type === 'presence' && h.event === 'join').forEach((h) => h.cb({ key: phone.key, newPresences: [{}] }));
        },
        send: async (m: { event: string; payload: unknown }) => bus.send(phone.key, m.event, m.payload),
        __phone: phone,
      };
      return ch;
    },
    removeChannel: async (ch: { __phone: { key: string } }) => {
      const i = phones.findIndex((p) => p.key === ch.__phone.key);
      if (i >= 0) phones.splice(i, 1);
    },
  },
}));
const bleStub = vi.hoisted(() => ({ status: 'connected', publish: () => {}, burst: () => {}, clock: null, followers: 0, fix: () => {} }));
vi.mock('../useStageBle', () => ({ useStageBle: () => bleStub }));
// No signal at the venue: the save fails with a network error.
// (The Stage order is saved with saveStageOrder since the live outbox; the account that queues it is the session's.)
vi.mock('@/lib/services/songs', () => ({ saveStageOrder: vi.fn(async () => ({ error: new TypeError('Failed to fetch') })) }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'u-admin' }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: async () => {} }));
const sendOrder = vi.hoisted(() => vi.fn(async (_op: unknown) => ({ error: null })));
vi.mock('@/lib/services/liveOutboxApi', () => ({
  liveOutboxApi: { order: sendOrder },
  keepOrderOffline: vi.fn(async (e: { message?: string }) => /fetch|network/i.test(String(e?.message))),
}));

import { useStageLive } from '../useStageLive';
import { saveStageOrder } from '@/lib/services/songs';
import { keepOrderOffline } from '@/lib/services/liveOutboxApi';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { keepRefused, queueLiveOp, readLiveOutbox, writeLiveOutbox } from '@/lib/liveOutbox';

const SONGS = [
  { id: 'row-1', songId: 'song-1', setNumber: 1 },
  { id: 'row-2', songId: 'song-2', setNumber: 1 },
  { id: 'row-3', songId: 'song-3', setNumber: 1 },
];
const phone = (isLeader: boolean) =>
  renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader }));

beforeEach(() => {
  phones.length = 0;
  vi.clearAllMocks();
});

describe('useStageLive: a reorder with no signal (audit #11)', () => {
  it("the new order stays on the band's phones when the save has no signal, and waits to be saved", async () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.move(0, 2));
    const moved = ['row-2', 'row-3', 'row-1'];
    expect(member.result.current.songs.map((s) => s.id)).toEqual(moved);
    await waitFor(() => expect(saveStageOrder).toHaveBeenCalled(), { timeout: 3000 });
    await waitFor(() => expect(keepOrderOffline).toHaveBeenCalled());
    await waitFor(() => expect(leader.result.current.saveState).toBe('waiting'));
    // Not reversed: neither on the leader nor on the member.
    expect(leader.result.current.songs.map((s) => s.id)).toEqual(moved);
    expect(member.result.current.songs.map((s) => s.id)).toEqual(moved);
  });

  it('the app closed a moment after the move: the order is on this device, to go when it opens again', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    let answer = (_: { error: Error | null }) => {};
    vi.mocked(saveStageOrder).mockReturnValueOnce(new Promise((r) => (answer = r)));
    const leader = phone(true);
    act(() => leader.result.current.move(0, 2));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(readLiveOutbox('u-admin')).toMatchObject([{ kind: 'order', setlistId: 'list-1', eventId: 'gig-1', rows: [{ id: 'row-2' }, { id: 'row-3' }, { id: 'row-1' }], before: [{ id: 'row-1' }, { id: 'row-2' }, { id: 'row-3' }] }]);
    // It got there after all: not sent again after a newer order.
    await waitFor(() => expect(saveStageOrder).toHaveBeenCalledTimes(1));
    await act(async () => answer({ error: null }));
    expect(readLiveOutbox('u-admin')).toEqual([]);
    expect(leader.result.current.saveState).toBe('saved');
  });

  // Live opened again on an order still waiting (update proof, Dec 26): the songs on screen are in that order already.
  it('moved again while an order waits: this one takes its place, over the setlist the first was made on', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    const rows = ['row-1', 'row-2', 'row-3'].map((id, i) => ({ id, setlist_id: 'list-1', song_id: `song-${i + 1}`, set_number: 1, position: i + 1 }));
    const before = ['row-3', 'row-1', 'row-2'].map((id) => ({ id, songId: id.replace('row', 'song'), setNumber: 1 }));
    queueLiveOp('u-admin', { kind: 'order', setlistId: 'list-1', eventId: 'gig-1', rows, before });
    const leader = phone(true);
    act(() => leader.result.current.move(0, 2));
    await waitFor(() => expect(sendOrder).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(saveStageOrder).not.toHaveBeenCalled();
    expect(sendOrder.mock.calls[0][0]).toMatchObject({ kind: 'order', rows: [{ id: 'row-2' }, { id: 'row-3' }, { id: 'row-1' }], before });
    await waitFor(() => expect(readLiveOutbox('u-admin')).toEqual([]));
  });

  it('any other failure (no permission) still goes back to the saved order, for everyone', async () => {
    vi.mocked(saveStageOrder).mockResolvedValueOnce({ error: new Error('permission denied') });
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.move(0, 2));
    await waitFor(() => expect(leader.result.current.saveState).toBe('error'), { timeout: 3000 });
    expect(member.result.current.songs.map((s) => s.id)).toEqual(['row-1', 'row-2', 'row-3']);
  });

  const kept = (ids: number[]) => ids.map((n, i) => ({ id: `row-${n}`, setlist_id: 'list-1', song_id: `song-${n}`, set_number: 1, position: i + 1 }));
  const was = (ids: number[]) => ids.map((n) => ({ id: `row-${n}`, songId: `song-${n}`, setNumber: 1 }));
  const at = (ids: number[]) => ids.map((n) => SONGS[n - 1]);
  const ids = (h: { result: { current: { songs: { id?: string }[] } } }) => h.result.current.songs.map((s) => s.id);

  it('moved again while the first is being saved: the second waits for it and goes over it, nothing is taken back', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    let answer = (_: { error: Error | null }) => {};
    vi.mocked(saveStageOrder).mockReturnValueOnce(new Promise((r) => (answer = r)));
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.move(0, 2));
    await waitFor(() => expect(saveStageOrder).toHaveBeenCalledTimes(1), { timeout: 3000 });
    act(() => leader.result.current.move(0, 1));
    await waitFor(() => expect(readLiveOutbox('u-admin')).toMatchObject([{ kind: 'order', rows: [{ id: 'row-3' }, { id: 'row-2' }, { id: 'row-1' }], tried: [was([2, 3, 1])] }]), { timeout: 3000 });
    expect(sendOrder).not.toHaveBeenCalled();
    // Refused in the end, or landed: the newer one says how it went.
    await act(async () => answer({ error: Object.assign(new Error('changed'), { code: 'BW_SETLIST_CONFLICT' }) }));
    await waitFor(() => expect(sendOrder).toHaveBeenCalledTimes(1));
    expect(saveStageOrder).toHaveBeenCalledTimes(1);
    expect(ids(leader)).toEqual(['row-3', 'row-2', 'row-1']);
    expect(ids(member)).toEqual(['row-3', 'row-2', 'row-1']);
    expect(leader.result.current.saveState).not.toBe('error');
  });

  it('an order that waited is refused while Live is open: said, and everyone goes back to the saved one', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    const op = { kind: 'order' as const, setlistId: 'list-1', eventId: 'gig-1', rows: kept([3, 1, 2]), before: was([1, 2, 3]) };
    queueLiveOp('u-admin', op);
    const leader = renderHook(({ songs }) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs, open: true, isLeader: true }), { initialProps: { songs: at([3, 1, 2]) } });
    const member = phone(false);
    act(() => {
      keepRefused('u-admin', op, 'refused', 'changed');
      writeLiveOutbox('u-admin', []);
    });
    expect(leader.result.current.saveState).toBe('error');
    expect(ids(leader)).toEqual(['row-1', 'row-2', 'row-3']);
    // The page reads the setlist again: as somebody else left it.
    leader.rerender({ songs: at([2, 1, 3]) });
    expect(ids(leader)).toEqual(['row-2', 'row-1', 'row-3']);
    expect(ids(member)).toEqual(['row-2', 'row-1', 'row-3']);
  });

  it('Live opened again with an order that waits: who is in, and who comes later, reads what the leader reads', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    queueLiveOp('u-admin', { kind: 'order', setlistId: 'list-1', eventId: 'gig-1', rows: kept([3, 1, 2]), before: was([1, 2, 3]) });
    const early = phone(false);
    const leader = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: at([3, 1, 2]), open: true, isLeader: true }));
    await waitFor(() => expect(ids(early)).toEqual(['row-3', 'row-1', 'row-2']), { timeout: 4000 });
    const late = phone(false);
    await waitFor(() => expect(ids(late)).toEqual(ids(leader)));
    expect(late.result.current.songs[late.result.current.index].id).toBe(leader.result.current.songs[leader.result.current.index].id);
  });

  // Read again on Dec 27: the order went out once, and only if the leader hadn't changed song yet.
  it('Live opened again with an order that waits, and the next song at once: the band reads that order, who comes later too', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    queueLiveOp('u-admin', { kind: 'order', setlistId: 'list-1', eventId: 'gig-1', rows: kept([3, 1, 2]), before: was([1, 2, 3]) });
    const early = phone(false);
    const leader = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: at([3, 1, 2]), open: true, isLeader: true }));
    act(() => leader.result.current.go(1));
    expect(ids(early)).toEqual(['row-3', 'row-1', 'row-2']);
    const late = phone(false);
    await waitFor(() => expect(ids(late)).toEqual(['row-3', 'row-1', 'row-2']));
    expect(late.result.current.songs[late.result.current.index].id).toBe('row-1');
  });

  it('nothing waits: the next song says no order, as always', () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    const early = phone(false);
    const leader = renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: at([3, 1, 2]), open: true, isLeader: true }));
    act(() => leader.result.current.go(1));
    expect(ids(early)).toEqual(['row-1', 'row-2', 'row-3']);
  });

  it('the app goes away while the first is on its way and a second waits: the second is the one kept', async () => {
    localStorage.clear();
    setDeviceAccount('u-admin');
    vi.mocked(saveStageOrder).mockReturnValueOnce(new Promise(() => {}));
    const leader = phone(true);
    act(() => leader.result.current.move(0, 2));
    await waitFor(() => expect(saveStageOrder).toHaveBeenCalledTimes(1), { timeout: 3000 });
    act(() => leader.result.current.move(0, 1));
    await waitFor(() => expect(readLiveOutbox('u-admin')).toHaveLength(1), { timeout: 3000 });
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(readLiveOutbox('u-admin')).toMatchObject([{ kind: 'order', rows: [{ id: 'row-3' }, { id: 'row-2' }, { id: 'row-1' }], tried: [was([2, 3, 1])] }]);
  });
});
