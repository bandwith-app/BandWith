// @vitest-environment jsdom
// Final audit H2: two tabs sent the same waiting gig at once, and the slower one deleted it from the server.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({ created: [] as string[], rows: [] as { for_event_id?: string }[], hold: null as null | Promise<void> }));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({}),
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
  },
}));
vi.mock('@/lib/services/events', () => ({
  createEvent: async (e: { id: string; for_event_id?: string }) => {
    s.created.push(e.id);
    s.rows.push(e);
    await s.hold;
    return { data: { id: e.id }, error: null };
  },
}));

/** The browser's lock manager, shared by the tabs of a test; `tab`: who asks. */
class Locks {
  held = new Map<string, { clientId: string; drop: (e: unknown) => void }>();
  waiting: { name: string; go: () => void }[] = [];
  tab = 'a';
  query = async () => ({ held: [...this.held].map(([name, h]) => ({ name, clientId: h.clientId })), pending: [] });
  request = (name: string, b: unknown, c?: unknown) => {
    const cb = (c ?? b) as (lock: unknown) => unknown;
    const o = (c ? b : {}) as { ifAvailable?: boolean; steal?: boolean; signal?: AbortSignal };
    const clientId = this.tab;
    return new Promise((resolve, reject) => {
      const run = () => {
        const mine = { clientId, drop: reject };
        this.held.set(name, mine);
        Promise.resolve(cb({ name })).then(resolve, reject).finally(() => {
          if (this.held.get(name) !== mine) return;
          this.held.delete(name);
          const i = this.waiting.findIndex((w) => w.name === name);
          if (i >= 0) this.waiting.splice(i, 1)[0].go();
        });
      };
      const now = this.held.get(name);
      if (!now) return run();
      if (o.steal) { now.drop(new DOMException('stolen', 'AbortError')); return run(); }
      if (o.ifAvailable) return void Promise.resolve(cb(null)).then(resolve, reject);
      const w = { name, go: run };
      this.waiting.push(w);
      o.signal?.addEventListener('abort', () => {
        const i = this.waiting.indexOf(w);
        if (i >= 0) { this.waiting.splice(i, 1); reject(new DOMException('aborted', 'AbortError')); }
      });
    });
  };
}
let locks: Locks;
const useLocks = (value: unknown) => Object.defineProperty(navigator, 'locks', { configurable: true, value });
/** Another tab: its own copy of the app's code, the same storage and the same locks. */
const tab = async () => {
  vi.resetModules();
  const q = await import('../syncQueue');
  q.setOfflineQueueUser('u1');
  return q;
};
const GIG = '33333333-3333-4333-8333-333333333333';
const keepGig = (q: Awaited<ReturnType<typeof tab>>) =>
  q.enqueueMutation('create_event', { eventData: { id: 'offline_ev_1', band_id: 'b1', title: 'Loft', created_by: 'u1' }, memberIds: [], clientId: GIG }, 'offline_ev_1');

beforeEach(() => { localStorage.clear(); s.created = []; s.rows = []; s.hold = null; locks = new Locks(); useLocks(locks); });
afterEach(() => { vi.useRealTimers(); useLocks(undefined); });

describe('one pass at a time across tabs', () => {
  it('the second tab sends nothing while the first one sends, then looks again', async () => {
    const a = await tab();
    await keepGig(a);
    let go = () => {};
    s.hold = new Promise<void>((r) => (go = r));
    const first = a.processSyncQueue();
    await vi.waitFor(() => expect(s.created).toHaveLength(1));

    locks.tab = 'b';
    const b = await tab();
    const again = vi.fn();
    window.addEventListener('bw:sync-now', again);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    expect((await b.processSyncQueue()).synced).toBe(0);
    expect(s.created).toEqual([GIG]);
    vi.advanceTimersByTime(5000);
    expect(again).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    window.removeEventListener('bw:sync-now', again);

    go();
    expect((await first).synced).toBe(1);
    await b.processSyncQueue();
    expect(s.created).toEqual([GIG]);
    expect(await b.getPendingMutations()).toEqual([]);
  });

  it('"Send now" waits for the other tab, then sends what is left', async () => {
    const a = await tab();
    await keepGig(a);
    let go = () => {};
    s.hold = new Promise<void>((r) => (go = r));
    const first = a.processSyncQueue();
    await vi.waitFor(() => expect(s.created).toHaveLength(1));
    locks.tab = 'b';
    const b = await tab();
    const second = b.processSyncQueue(undefined, { force: true });
    await vi.waitFor(() => expect(locks.waiting).toHaveLength(1));
    go();
    await first;
    await second;
    expect(s.created).toEqual([GIG]);
  });

  it('a pass always gives the lock back, and the queue’s own lock never waits for it', async () => {
    const a = await tab();
    await keepGig(a);
    await a.processSyncQueue();
    await vi.waitFor(() => expect(locks.held.size).toBe(0));
    expect((await a.processSyncQueue()).synced).toBe(0);
  });

  it('without the browser’s locks, or when they fail, a pass runs as it did', async () => {
    useLocks(undefined);
    const a = await tab();
    await keepGig(a);
    expect((await a.processSyncQueue()).synced).toBe(1);
    const { takePass } = await import('../oneTabPass');
    useLocks({ request: () => { throw new Error('SecurityError'); } });
    vi.spyOn(console, 'warn').mockImplementationOnce(() => {});
    expect(await takePass()).toMatchObject({ release: expect.any(Function) });
  });

  it('taken over while it sends: the rest is left to the other tab', async () => {
    const a = await tab();
    await keepGig(a);
    const second = '44444444-4444-4444-8444-444444444444';
    await a.enqueueMutation('create_event', { eventData: { id: 'offline_ev_2', band_id: 'b1', title: 'Pier', created_by: 'u1' }, memberIds: [], clientId: second }, 'offline_ev_2');
    let go = () => {};
    s.hold = new Promise<void>((r) => (go = r));
    const first = a.processSyncQueue();
    await vi.waitFor(() => expect(s.created).toEqual([GIG]));
    void locks.request('bw:offline_pass', { steal: true }, () => new Promise(() => {}));
    await new Promise((r) => setTimeout(r, 0));
    go();
    await first;
    expect(s.created).toEqual([GIG]);
    expect((await a.getPendingMutations()).map((m) => m.payload.clientId)).toEqual([second]);
  });

  it('a rehearsal for a gig made with no signal too keeps its gig', async () => {
    const a = await tab();
    await keepGig(a);
    await a.enqueueMutation('create_event', { eventData: { id: 'offline_ev_2', band_id: 'b1', title: 'Run-through', created_by: 'u1', for_event_id: 'offline_ev_1' }, memberIds: [], clientId: '44444444-4444-4444-8444-444444444444' }, 'offline_ev_2');
    await a.processSyncQueue();
    expect(s.rows.map((r) => r.for_event_id)).toEqual([undefined, GIG]);
  });
});

describe('takePass', () => {
  const load = async () => { vi.resetModules(); return import('../oneTabPass'); };

  it('waits no longer than asked', async () => {
    const a = await load();
    expect(await a.takePass()).toMatchObject({ release: expect.any(Function) });
    const b = await load();
    expect(await b.takePass(30)).toBeNull();
  });

  it('a tab stuck for two minutes is taken over; another tab’s turn starts the count again', async () => {
    const a = await load();
    const release = await a.takePass();
    const b = await load();
    const now = vi.spyOn(Date, 'now');
    const at = (ms: number) => now.mockReturnValue(ms);
    at(1_000);
    expect(await b.takePass()).toBeNull();
    at(61_000);
    expect(await b.takePass()).toBeNull();
    at(1_000 + b.STUCK_PASS_MS - 1);
    expect(await b.takePass()).toBeNull();
    release!.release();
    await vi.waitFor(() => expect(locks.held.size).toBe(0));
    locks.tab = 'c';
    const c = await load();
    await c.takePass();
    at(1_000 + b.STUCK_PASS_MS);
    expect(await b.takePass()).toBeNull();
    at(61_000 + b.STUCK_PASS_MS);
    expect(await b.takePass()).toBeNull();
    at(1_000 + 2 * b.STUCK_PASS_MS);
    expect(await b.takePass()).toMatchObject({ release: expect.any(Function) });
    now.mockRestore();
  });

  it('refused once long ago, then again: a new wait, never taken over at once', async () => {
    const a = await load();
    await a.takePass();
    const b = await load();
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    expect(await b.takePass()).toBeNull();
    now.mockReturnValue(3_600_000);
    expect(await b.takePass()).toBeNull();
    now.mockRestore();
  });
});
