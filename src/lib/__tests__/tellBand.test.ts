// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Whoever has to hear of a save does, also when the app is closed right then: once, by the account that saved, and only while it is still news. */
type Row = Record<string, unknown>;
const server = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  told: [] as { name: string; args: Record<string, unknown> }[],
  /** The answer to a notice; a promise that never ends: the app is closed before it. */
  answer: (() => ({ error: null })) as () => unknown,
  session: 'u1',
}));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const where: [string, unknown][] = [];
    let one = false;
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c: string, v: unknown) => (where.push([c, v]), q),
      maybeSingle: () => ((one = true), q),
      insert: (rows: Row[]) => {
        const there = server.tables[table] ??= [];
        if (rows.some((r) => there.some((x) => x.id === r.id))) return Promise.resolve({ error: { code: '23505' } });
        there.push(...rows);
        return Promise.resolve(server.answer());
      },
      then: (ok: (r: unknown) => unknown) => {
        const rows = (server.tables[table] ?? []).filter((r) => where.every(([c, v]) => r[c] === v));
        return Promise.resolve({ data: one ? rows[0] ?? null : rows, error: null }).then(ok);
      },
    };
    return q;
  };
  return {
    getSafeUser: async () => ({ data: { user: { id: server.session } } }),
    supabase: { from, rpc: (name: string, args: Row) => (server.told.push({ name, args }), Promise.resolve(server.answer())), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } },
  };
});
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => server.session }));

const never = () => new Promise(() => {});
let locksHeld = new Set<string>();
const online = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

/** A new page: only the device's storage stays. */
async function open(user = 'u1') {
  vi.resetModules();
  locksHeld = new Set();
  const [account, writes, over, news, notify, notices] = await Promise.all([
    import('../deviceAccount'), import('../heldWrites'), import('../offline/handOver'), import('../tellBand'), import('../services/setlistNotify'), import('../services/notifications'),
  ]);
  account.setDeviceAccount(user);
  server.session = user;
  return {
    writes, news, ...notify, notices,
    start: async () => {
      await writes.freeHeld(user);
      await over.handOver(user);
      await news.tellKept(user);
    },
  };
}
const change = { moved: 2, added: 1, removed: 0 };
const setlist = { setlistId: 'sl1', eventId: 'ev1', change };
const day = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

beforeEach(() => {
  localStorage.clear();
  online(true);
  Object.assign(server, {
    tables: { events: [{ id: 'ev1', event_date: day(3) }], songs: [{ id: 's1', updated_at: '2026-12-26T10:00:00Z', updated_by: 'u1' }], setlists: [{ id: 'sl1', name: 'Friday' }], band_members: [{ user_id: 'u1', band_id: 'b1', is_active: true }, { user_id: 'u2', band_id: 'b1', is_active: true }] },
    told: [], answer: () => ({ error: null }), session: 'u1',
  });
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (name: string, run: () => Promise<unknown>) => (locksHeld.add(name), run()), query: async () => ({ held: [...locksHeld].map((name) => ({ name })), pending: [] }) },
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('the app closed while the band was being told', () => {
  it('a setlist and a song: told when it opens again, once', async () => {
    server.answer = never;
    const a = await open();
    void a.notifySetlistSaved(setlist);
    void a.notifySongUpdated('s1', ['key']);
    server.told = [];
    server.answer = () => ({ error: null });
    const b = await open();
    await b.start();
    await b.start();
    await (await open()).start();
    expect(server.told).toEqual([
      { name: 'bw_notify_setlist_saved', args: { p_setlist_id: 'sl1', p_event_id: 'ev1', p_moved: 2, p_added: 1, p_removed: 0, p_renamed: false } },
      { name: 'bw_notify_song_updated', args: { p_song_id: 's1', p_fields: ['key'] } },
    ]);
  });

  it('a song added: the note may be there already, and nobody gets a second one', async () => {
    server.answer = never;
    const a = await open();
    void a.notices.notifySongAdded('b1', { id: 's1', title: 'Paper Boats' }, { suggested: false, byName: 'Sam' });
    await vi.waitFor(() => expect(server.tables.notifications).toHaveLength(1));
    server.answer = () => ({ error: null });
    const b = await open();
    await b.start();
    expect(server.tables.notifications).toEqual([expect.objectContaining({ user_id: 'u2', type: 'song_added' })]);
    expect(b.writes.kept('tap', 'u1')).toEqual([]);
  });

  it('answered, or refused: nothing is left to tell', async () => {
    const a = await open();
    await a.notifySetlistSaved(setlist);
    server.answer = () => ({ error: { code: '42501', message: 'Only band admins can change setlists' } });
    await a.notifySongUpdated('s1', ['key']);
    expect(a.writes.kept('tap', 'u1')).toEqual([]);
    await (await open()).start();
    expect(server.told).toHaveLength(2);
  });

  it('another account opens it: not told by them, told when the first is in again', async () => {
    server.answer = never;
    void (await open()).notifySetlistSaved(setlist);
    server.told = [];
    server.answer = () => ({ error: null });
    await (await open('u2')).start();
    expect(server.told).toEqual([]);
    await (await open()).start();
    expect(server.told).toHaveLength(1);
  });

  it('a page still open is telling it: this one leaves it alone', async () => {
    server.answer = never;
    void (await open()).notifySetlistSaved(setlist);
    const still = new Set(locksHeld);
    server.told = [];
    server.answer = () => ({ error: null });
    const b = await open();
    still.forEach((l) => locksHeld.add(l));
    await b.start();
    expect(server.told).toEqual([]);
  });
});

describe('no signal', () => {
  it('goes when it is back', async () => {
    const a = await open();
    server.answer = () => ({ error: { message: 'TypeError: Failed to fetch', code: '' } });
    await a.notifySetlistSaved(setlist);
    server.told = [];
    server.answer = () => ({ error: null });
    online(false);
    await a.start();
    expect(server.told).toEqual([]);
    online(true);
    await a.start();
    await a.start();
    expect(server.told).toHaveLength(1);
  });
});

describe('too late to be of use', () => {
  const closed = async () => {
    server.answer = never;
    void (await open()).notifySetlistSaved(setlist);
    server.told = [];
    server.answer = () => ({ error: null });
  };
  it('a day after: nobody is told', async () => {
    await closed();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 24 * 3_600_000 + 1000);
    const b = await open();
    await b.start();
    expect(server.told).toEqual([]);
    expect(b.writes.kept('tap', 'u1')).toEqual([]);
  });
  it('the gig is over, or gone: nobody is told', async () => {
    await closed();
    server.tables.events[0].event_date = day(-1);
    await (await open()).start();
    await closed();
    server.tables.events = [];
    await (await open()).start();
    expect(server.told).toEqual([]);
  });
});

describe('the app closed before the save itself was answered', () => {
  const songs = [{ song_id: 's2', set_number: 1 }, { song_id: 's1', set_number: 1 }];
  const stored = (ids: string[]) => ids.map((song_id, i) => ({ setlist_id: 'sl1', song_id, set_number: 1, position: i + 1 }));

  it('a setlist: told when the server has it so, not when it does not', async () => {
    (await open()).news.newsBefore({ what: 'setlist', ...setlist, want: { songs } });
    server.tables.setlist_songs = stored(['s1', 's2']);
    await (await open()).start();
    expect(server.told).toEqual([]);
    (await open()).news.newsBefore({ what: 'setlist', ...setlist, want: { songs } });
    server.tables.setlist_songs = stored(['s2', 's1']);
    await (await open()).start();
    expect(server.told).toHaveLength(1);
  });

  it('a song: told when it changed by my hand only', async () => {
    const seen = '2026-12-26T10:00:00+00:00';
    (await open()).news.newsBefore({ what: 'song', songId: 's1', fields: ['tempo'], seen });
    await (await open()).start();
    expect(server.told).toEqual([]);
    (await open()).news.newsBefore({ what: 'song', songId: 's1', fields: ['tempo'], seen });
    Object.assign(server.tables.songs[0], { updated_at: '2026-12-26T10:05:00Z', updated_by: 'u2' });
    await (await open()).start();
    expect(server.told).toEqual([]);
    (await open()).news.newsBefore({ what: 'song', songId: 's1', fields: ['tempo'], seen });
    server.tables.songs[0].updated_by = 'u1';
    await (await open()).start();
    expect(server.told).toHaveLength(1);
  });

  it('a song added that never reached the server: nobody is told', async () => {
    (await open()).news.newsBefore({ what: 'added', bandId: 'b1', song: { id: 's9', title: 'Never Sent' } });
    await (await open()).start();
    expect(server.tables.notifications ?? []).toEqual([]);
  });
});
