import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const getChats = vi.fn();
const eventsNotThere = vi.fn();
const store = new Map<string, unknown>();
let cacheDelay = 0;
const rt = vi.hoisted(() => ({ onStatus: null as null | ((s: string) => void) }));

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'me' } }) }));
vi.mock('@/lib/services/chats', () => ({
  getChats: (...a: unknown[]) => getChats(...a),
  eventsNotThere: (...a: unknown[]) => eventsNotThere(...a),
  subscribeToNewMessages: (_cb: unknown, opts?: { onStatus?: (s: string) => void }) => {
    rt.onStatus = opts?.onStatus ?? null;
    return () => {};
  },
  subscribeToReceipts: () => () => {},
}));
vi.mock('@/lib/offline/storage', async (importOriginal) => ({
  // The chat outbox helpers (#292's block) stay real.
  ...(await importOriginal<typeof import('@/lib/offline/storage')>()),
  getCacheKey: (u: string, b: string | undefined, k: string) => `bw:${u}:${b || 'global'}:${k}`,
  // A slow device: the value is read now, the answer arrives `cacheDelay` ms later.
  getOfflineItem: async (k: string) => {
    const value = store.get(k) ?? null;
    if (cacheDelay) await new Promise((r) => setTimeout(r, cacheDelay));
    return value;
  },
  setOfflineItem: async (k: string, v: unknown) => { store.set(k, v); },
  onCachedRolesChanged: () => () => {},
}));

const notMine = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/offline/chatCopies', () => ({ dropChatsNotMine: notMine }));
import { useChats } from '../useData';
import { setDeviceAccount, __resetDeviceAccount } from '@/lib/deviceAccount';
import { CHAT_LIST_FALLBACK_POLL_MS } from '@/lib/chatSync';

const chat = (id: string) => ({ id, type: 'direct', participants: [] }) as any;

beforeEach(() => {
  store.clear();
  cacheDelay = 0;
  try { localStorage.clear(); } catch { /* none */ }
  getChats.mockReset();
  rt.onStatus = null;
});

describe('useChats', () => {
  it('keeps the list when a refetch fails (offline, network blip)', async () => {
    getChats.mockResolvedValueOnce({ data: [chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    getChats.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    await act(async () => { await result.current.refetch(); });
    expect(result.current.chats.map((c) => c.id)).toEqual(['c1']);
    expect(result.current.error).toBeTruthy();
  });

  it('a whole list read: the messages kept of any other chat go; an answer that isn’t whole takes nothing', async () => {
    setDeviceAccount('me');
    notMine.mockClear();
    getChats.mockResolvedValueOnce({ data: [chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    expect(notMine).not.toHaveBeenCalled();
    getChats.mockResolvedValueOnce({ data: [chat('c1')], error: null, allChatIds: ['c1', 'hidden'] });
    await act(async () => { await result.current.refetch(); });
    expect(notMine).toHaveBeenCalledWith('me', ['c1', 'hidden'], expect.any(Number));
    __resetDeviceAccount();
  });

  it('a count that could not be read: the one shown stays, the list is not taken as read, asked once more', async () => {
    vi.useFakeTimers();
    try {
      const bad = { data: [{ ...chat('c1'), unread_count: 0, unread_unknown: true }], error: null };
      getChats.mockResolvedValueOnce({ data: [{ ...chat('c1'), unread_count: 3 }], error: null });
      const { result } = renderHook(() => useChats());
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
      const first = result.current.readAt();
      expect(first).toBeGreaterThan(0);
      getChats.mockResolvedValue(bad);
      await act(async () => { await result.current.refetch(); });
      expect(result.current.chats[0].unread_count).toBe(3);
      expect(result.current.readAt()).toBe(first);
      const asked = getChats.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
      expect(getChats).toHaveBeenCalledTimes(asked + 1);
      // Back in front, and it fails again: once more this time too.
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(2000); });
      const back = getChats.mock.calls.length;
      expect(back).toBeGreaterThan(asked + 1);
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      expect(getChats).toHaveBeenCalledTimes(back + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('which band chats I took off my list: unknown until the server answers, then kept while it is read again', async () => {
    store.set('bw:me:global:chats_list', [chat('c1')]);
    let answer = (_: unknown) => {};
    getChats.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    expect(result.current.removedBands).toBeNull();
    await act(async () => { answer({ data: [chat('c1')], error: null, removedBandIds: ['b1'] }); });
    expect(result.current.removedBands).toEqual(['b1']);
    getChats.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    await act(async () => { await result.current.refetch(); });
    expect(result.current.removedBands).toEqual(['b1']);
  });

  it('shows the last list from this device while offline', async () => {
    store.set('bw:me:global:chats_list', [chat('c9')]);
    getChats.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats.map((c) => c.id)).toEqual(['c9']));
  });

  it('no chat on the server, then a slow read of the saved list: the old chat stays away', async () => {
    store.set('bw:me:global:chats_list', [chat('left')]);
    cacheDelay = 40;
    getChats.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
    expect(result.current.chats).toEqual([]);
  });

  it('a request that failed before the slow read is no answer: the saved list still shows', async () => {
    store.set('bw:me:global:chats_list', [chat('c9')]);
    cacheDelay = 40;
    getChats.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.error).toBeTruthy());
    await waitFor(() => expect(result.current.chats.map((c) => c.id)).toEqual(['c9']));
  });

  // Typed text is never dropped in silence (hub, Dec 23): what was written for a
  // chat that went meanwhile is said, with its reason, and stays on the phone.
  describe('a message that its chat no longer takes', () => {
    const inChat = (chatId: string, clientId: string, refused?: string) => ({ chatId, clientId, body: `Text ${clientId}`, createdAt: '2026-12-22T10:00:00.000Z', ...(refused === undefined ? {} : { refused }) });
    const of = (id: string, event_id: string | null, band_id = 'b1') => ({ ...chat(id), type: event_id ? 'event' : 'group', event_id, band_id });
    const told: unknown[] = [];
    let off = () => {};
    beforeEach(async () => {
      told.length = 0;
      eventsNotThere.mockReset().mockResolvedValue(new Set(['e1']));
      off = (await import('@/lib/unsentText')).onUnsentText((x) => told.push(x));
    });
    afterEach(() => off());

    it('its event deleted by somebody else: said so, and nothing leaves the outbox', async () => {
      const { putChatOutbox, listChatOutbox } = await import('@/lib/chatOutbox');
      await putChatOutbox('me', inChat('gig', 'r1', ''));
      await putChatOutbox('me', inChat('gig', 'w1'));
      store.set('bw:me:global:chats_list', [of('gig', 'e1'), of('band', null)]);
      getChats.mockResolvedValue({ data: [of('band', null)], error: null, allChatIds: ['band'] });
      renderHook(() => useChats());
      await waitFor(() => expect(told).toEqual([{ userId: 'me', items: [{ clientId: 'r1', body: 'Text r1', why: 'event' }] }]));
      expect(eventsNotThere).toHaveBeenCalledWith(['e1']);
      expect((await listChatOutbox('me')).map((x) => x.clientId)).toEqual(['r1', 'w1']);
    });

    it('the chat open when its event goes: said as well, once it is off the list', async () => {
      const { putChatOutbox } = await import('@/lib/chatOutbox');
      const { chatsGone } = await import('@/lib/chatsGone');
      getChats.mockResolvedValue({ data: [of('gig', 'e1'), of('band', null)], error: null, allChatIds: ['gig', 'band'] });
      const { result } = renderHook(() => useChats());
      await waitFor(() => expect(result.current.chats).toHaveLength(2));
      await putChatOutbox('me', inChat('gig', 'r1', ''));
      getChats.mockResolvedValue({ data: [of('band', null)], error: null, allChatIds: ['band'] });
      act(() => chatsGone({ chatIds: ['gig'] })); // what the open chat says
      await waitFor(() => expect(told).toEqual([{ userId: 'me', items: [{ clientId: 'r1', body: 'Text r1', why: 'event' }] }]));
    });

    it('its deletion heard here: the words say deleted; a gig I was only taken off: they speak of the chat', async () => {
      const { putChatOutbox } = await import('@/lib/chatOutbox');
      const { chatsGone } = await import('@/lib/chatsGone');
      getChats.mockResolvedValue({ data: [of('gig', 'e1'), of('gig2', 'e2')], error: null, allChatIds: ['gig', 'gig2'] });
      const { result } = renderHook(() => useChats());
      await waitFor(() => expect(result.current.chats).toHaveLength(2));
      await putChatOutbox('me', inChat('gig', 'r1', ''));
      await putChatOutbox('me', inChat('gig2', 'r2', ''));
      eventsNotThere.mockResolvedValue(new Set());
      getChats.mockResolvedValue({ data: [], error: null, allChatIds: [] });
      act(() => chatsGone({ eventIds: ['e1'] }));
      await waitFor(() => expect(told).toHaveLength(1));
      expect((told[0] as { items: { why: string }[] }).items.map((x) => x.why)).toEqual(['deleted', 'chat']);
      expect(eventsNotThere).toHaveBeenCalledWith(['e2']);
    });

    it('refused after the list was read, the chat closed: the list is read again', async () => {
      const { putChatOutbox, CHAT_OUTBOX_EVENT } = await import('@/lib/chatOutbox');
      getChats.mockResolvedValue({ data: [of('gig', 'e1'), of('band', null)], error: null, allChatIds: ['gig', 'band'] });
      const { result } = renderHook(() => useChats());
      await waitFor(() => expect(result.current.chats).toHaveLength(2));
      getChats.mockResolvedValue({ data: [of('band', null)], error: null, allChatIds: ['band'] });
      await putChatOutbox('me', inChat('gig', 'r1', ''));
      act(() => { window.dispatchEvent(new CustomEvent(CHAT_OUTBOX_EVENT, { detail: { userId: 'me', sent: [], refused: [{ chatId: 'gig', clientId: 'r1', reason: '', denied: true }] } })); });
      await waitFor(() => expect(told).toEqual([{ userId: 'me', items: [{ clientId: 'r1', body: 'Text r1', why: 'event' }] }]));
    });
  });

  // Asked for me, answered once somebody else is in: with their session my chats read as none,
  // and my "Not sent" messages would have been thrown away.
  it('an empty answer that comes after another account signed in: my refused messages stay', async () => {
    const { putChatOutbox, listChatOutbox } = await import('@/lib/chatOutbox');
    await putChatOutbox('me', { chatId: 'mine', clientId: 'r9', body: 'Not sent', createdAt: '2026-11-22T10:00:00.000Z', refused: '' });
    setDeviceAccount('me');
    let answer: (v: unknown) => void = () => {};
    getChats.mockImplementation(() => new Promise((r) => { answer = r; }));
    renderHook(() => useChats());
    try {
      setDeviceAccount('somebody-else');
      await act(async () => { answer({ data: [], error: null, allChatIds: [] }); await new Promise((r) => setTimeout(r, 20)); });
      expect((await listChatOutbox('me')).map((x) => x.clientId)).toEqual(['r9']);
      expect(store.has('bw:me:global:chats_list')).toBe(false);
    } finally {
      __resetDeviceAccount();
    }
  });

  it("a band-filtered list says nothing of another band's chat (the account's whole list decides)", async () => {
    const { putChatOutbox, listChatOutbox } = await import('@/lib/chatOutbox');
    const { onUnsentText } = await import('@/lib/unsentText');
    const told: string[][] = [];
    const off = onUnsentText((x) => told.push(x.items.map((i) => i.clientId)));
    await putChatOutbox('me', { chatId: 'other-band-chat', clientId: 'r2', body: 'Not sent', createdAt: '2026-11-22T10:00:00.000Z', refused: '' });
    await putChatOutbox('me', { chatId: 'gone', clientId: 'r3', body: 'Not sent either', createdAt: '2026-11-22T10:01:00.000Z', refused: '' });
    getChats.mockResolvedValue({ data: [chat('c1')], error: null, allChatIds: ['c1', 'other-band-chat'] });
    const { result } = renderHook(() => useChats('band-1'));
    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    await waitFor(() => expect(told).toEqual([['r3']]));
    expect(await listChatOutbox('me')).toHaveLength(2);
    off();
  });

  // Claude #291 CR6 M3: a list that isn't known to be complete (a lookup
  // failed or was dropped) prunes nothing.
  it('a list without the complete chat ids drops nothing', async () => {
    const { putChatOutbox, listChatOutbox } = await import('@/lib/chatOutbox');
    await putChatOutbox('me', { chatId: 'band-chat', clientId: 'r4', body: 'Not sent', createdAt: '2026-11-22T10:00:00.000Z', refused: '' });
    getChats.mockResolvedValue({ data: [chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    await act(async () => {});
    expect((await listChatOutbox('me')).map((x) => x.clientId)).toEqual(['r4']);
  });

  // Audit 07 #8: Realtime down while HTTP works, a DM arrives. The list and
  // the unread badge used to stay stale until something else refetched.
  describe('socket outage', () => {
    const flush = async (ms = 0) => {
      await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    };
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('polls slowly while the channel is down and picks up the missed message', async () => {
      getChats.mockResolvedValue({ data: [chat('c1')], error: null });
      const { result } = renderHook(() => useChats());
      await flush();
      await act(async () => { rt.onStatus?.('SUBSCRIBED'); });
      await act(async () => { rt.onStatus?.('CHANNEL_ERROR'); });
      await flush();
      getChats.mockResolvedValue({ data: [chat('dm-new'), chat('c1')], error: null });
      await flush(CHAT_LIST_FALLBACK_POLL_MS + 100);
      expect(result.current.chats.map((c) => c.id)).toEqual(['dm-new', 'c1']);
    });

    it('refetches once when the channel joins again, then stops polling', async () => {
      getChats.mockResolvedValue({ data: [chat('c1')], error: null });
      const { result } = renderHook(() => useChats());
      await flush();
      await act(async () => { rt.onStatus?.('SUBSCRIBED'); });
      await act(async () => { rt.onStatus?.('CLOSED'); });
      getChats.mockResolvedValue({ data: [chat('dm-new'), chat('c1')], error: null });
      await act(async () => { rt.onStatus?.('SUBSCRIBED'); });
      await flush();
      expect(result.current.chats.map((c) => c.id)).toEqual(['dm-new', 'c1']);
      const calls = getChats.mock.calls.length;
      await flush(CHAT_LIST_FALLBACK_POLL_MS * 4);
      expect(getChats.mock.calls.length).toBe(calls);
    });
  });
});

// Owner, Dec 23: an event deleted, its chat stayed on the phone, opened empty
// and could not be removed. And who I blocked must leave no number behind.
describe('A chat that is gone, a person that is blocked', () => {
  const offline = () => getChats.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
  const kept = () => store.get('bw:me:global:chats_list') as Array<{ id: string; unread_count: number; last_message?: unknown }>;

  it('an event deleted: its chat, its number and the offline copy go, and the list is read again', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    getChats.mockResolvedValueOnce({ data: [{ ...chat('gig'), type: 'event', event_id: 'e1', unread_count: 2 }, { ...chat('c1'), unread_count: 1 }], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(2));
    offline();
    const asked = getChats.mock.calls.length;
    await act(async () => { chatsGone({ eventIds: ['e1'] }); });
    await waitFor(() => expect(getChats.mock.calls.length).toBeGreaterThan(asked));
    expect(result.current.chats.map((c) => c.id)).toEqual(['c1']);
    expect(kept().map((c) => c.id)).toEqual(['c1']);
  });

  it('events of other bands deleted: nothing is read again; a whole series of mine: once', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    getChats.mockResolvedValue({ data: [{ ...chat('gig'), type: 'event', event_id: 'e1' }, { ...chat('gig2'), type: 'event', event_id: 'e2' }, chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(3));
    const asked = getChats.mock.calls.length;
    const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 450)); });
    await act(async () => { for (let i = 0; i < 20; i++) chatsGone({ eventIds: [`far-${i}`] }); });
    await wait();
    expect(getChats.mock.calls.length).toBe(asked);
    await act(async () => { chatsGone({ eventIds: ['e1'] }); chatsGone({ eventIds: ['e2'] }); });
    await wait();
    expect(getChats.mock.calls.length).toBe(asked + 1);
  });

  it('deleted while the first list is on its way: it is read again', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    let first: (v: unknown) => void = () => {};
    getChats.mockImplementationOnce(() => new Promise((r) => { first = r; }));
    getChats.mockResolvedValue({ data: [chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await act(async () => { chatsGone({ eventIds: ['e1'] }); });
    await act(async () => { first({ data: [{ ...chat('gig'), type: 'event', event_id: 'e1' }, chat('c1')], error: null }); });
    await waitFor(() => expect(result.current.chats.map((c) => c.id)).toEqual(['c1']));
  });

  it('an answer asked for before the deletion and come after it does not bring the chat back', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    const gig = { ...chat('gig'), type: 'event', event_id: 'e1' };
    getChats.mockResolvedValueOnce({ data: [gig, chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(2));
    let late: (v: unknown) => void = () => {};
    getChats.mockImplementationOnce(() => new Promise((r) => { late = r; }));
    act(() => { void result.current.refetch(); });
    offline();
    await act(async () => { chatsGone({ eventIds: ['e1'] }); });
    await act(async () => { late({ data: [gig, chat('c1')], error: null }); });
    expect(result.current.chats.map((c) => c.id)).toEqual(['c1']);
    expect(kept().map((c) => c.id)).toEqual(['c1']);
  });

  it('off a gig and back on it: its chat stays, whatever else is deleted later', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    getChats.mockResolvedValue({ data: [chat('gig'), chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(2));
    await act(async () => { chatsGone({ chatIds: ['gig'] }); });
    expect(result.current.chats.map((c) => c.id)).toEqual(['c1']);
    await waitFor(() => expect(result.current.chats).toHaveLength(2)); // put back: the list read again has it
    offline();
    await act(async () => { chatsGone({ eventIds: ['far'] }); });
    expect(result.current.chats.map((c) => c.id)).toEqual(['gig', 'c1']);
  });

  // The offline queue: its lineup refused, the gig is taken back and sent again under the same id.
  it('a gig taken back and made again with the same id: its chat is in the list', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    getChats.mockResolvedValue({ data: [chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(1));
    await act(async () => { chatsGone({ eventIds: ['e1'] }); });
    getChats.mockResolvedValue({ data: [{ ...chat('gig'), type: 'event', event_id: 'e1', unread_count: 1 }, chat('c1')], error: null });
    await act(() => result.current.refetch());
    expect(result.current.chats.map((c) => c.id)).toEqual(['gig', 'c1']);
  });

  it('two reads that crossed: the older one, answered last, changes nothing', async () => {
    const { chatsGone } = await import('@/lib/chatsGone');
    getChats.mockResolvedValueOnce({ data: [chat('gig'), chat('c1')], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(2));
    let late: (v: unknown) => void = () => {};
    getChats.mockImplementationOnce(() => new Promise((r) => { late = r; }));
    act(() => { void result.current.refetch(); });
    await act(async () => { chatsGone({ chatIds: ['gig'] }); });
    getChats.mockResolvedValue({ data: [chat('c1')], error: null });
    await act(() => result.current.refetch());
    await act(async () => { late({ data: [chat('gig'), chat('c1')], error: null }); });
    expect(result.current.chats.map((c) => c.id)).toEqual(['c1']);
    expect(result.current.loading).toBe(false);
  });

  it('blocked, even if the list can’t be read again: no direct chat, no preview of theirs, no number', async () => {
    const { blockPerson, unblockPerson } = await import('@/lib/blockedPeople');
    const { supabase } = await import('@/lib/supabase');
    const rpc = vi.spyOn(supabase, 'rpc').mockResolvedValue({ data: null, error: null } as never);
    getChats.mockResolvedValueOnce({ data: [
      { ...chat('dm'), participants: [{ user_id: 'me' }, { user_id: 'rude' }], unread_count: 1 },
      { ...chat('band'), type: 'band', participants: [{ user_id: 'me' }, { user_id: 'rude' }], unread_count: 3, last_message: { sender_id: 'rude', content: 'x' } },
      { ...chat('other'), type: 'band', unread_count: 4, last_message: { sender_id: 'sam', content: 'y' } },
    ], error: null });
    const { result } = renderHook(() => useChats());
    await waitFor(() => expect(result.current.chats).toHaveLength(3));
    offline();
    await act(() => blockPerson('me', 'rude'));
    await waitFor(() => expect(kept().map((c) => [c.id, c.unread_count, !!c.last_message])).toEqual([['band', 2, false], ['other', 4, true]]));
    expect(result.current.chats.map((c) => [c.id, c.unread_count, !!c.last_message])).toEqual([['band', 2, false], ['other', 4, true]]);
    await act(() => unblockPerson('me', 'rude'));
    rpc.mockRestore();
  });
});
