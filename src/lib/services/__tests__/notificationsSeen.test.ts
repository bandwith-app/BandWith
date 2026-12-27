/**
 * Owner, Dec 22: the bell's number stayed after the notification was opened.
 * A fake server with the two columns: opening an invite writes read_at alone,
 * so no number holds it and it still waits for its answer, here, on another
 * device and after a reload; a save that failed goes again with the next list.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import sendPush from '../../../../supabase/functions/send-push/index.ts?raw';

type Row = { id: string; user_id: string; type: string; title: string; data: Record<string, unknown>; read: boolean; read_at: string | null; created_at: string };
const srv = vi.hoisted(() => ({ rows: [] as Record<string, any>[], fail: false, hold: null as Promise<void> | null, patches: [] as [Record<string, unknown>, string[]][] }));

vi.mock('@/lib/supabase', () => {
  const from = () => {
    const tests: ((r: Record<string, any>) => boolean)[] = [];
    let patch: Record<string, unknown> | null = null;
    let head = false;
    const q: any = {
      select: (_c: string, o?: { head?: boolean }) => { head = !!o?.head; return q; },
      update: (p: Record<string, unknown>) => { patch = p; return q; },
      eq: (c: string, v: unknown) => { tests.push((r) => r[c] === v); return q; },
      neq: (c: string, v: unknown) => { tests.push((r) => r[c] !== v); return q; },
      is: (c: string, v: unknown) => { tests.push((r) => (r[c] ?? null) === v); return q; },
      in: (c: string, v: unknown[]) => { tests.push((r) => v.includes(r[c])); return q; },
      not: (c: string, _op: string, v: string) => { const list = v.slice(1, -1).split(','); tests.push((r) => !list.includes(r[c])); return q; },
      order: () => q,
      limit: () => q,
      then: (ok: (v: unknown) => unknown) => {
        const hits = srv.rows.filter((r) => tests.every((t) => t(r)));
        if (patch) {
          if (srv.fail) return Promise.resolve({ data: null, error: new Error('Failed to fetch') }).then(ok);
          srv.patches.push([patch, hits.map((r) => r.id)]);
          hits.forEach((r) => Object.assign(r, patch));
          return Promise.resolve({ data: null, error: null }).then(ok);
        }
        const answer = { data: head ? null : hits.map((r) => ({ ...r })), count: hits.length, error: null };
        return (srv.hold ?? Promise.resolve()).then(() => answer).then(ok);
      },
    };
    return q;
  };
  return { supabase: { from }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});

import { getNotifications, getUnreadCount, markAsRead, markSeen } from '../notifications';
import { __resetInboxSeenForTest } from '@/lib/inboxSeen';
import { clearAllSplit, isNew, lookedAs, needsYourAnswer } from '@/lib/inboxClear';
import { isFinanceAttention } from '@/lib/financeAttention';

const row = (id: string, type: string, over: Partial<Row> = {}): Row =>
  ({ id, user_id: 'me', type, title: id, data: { event_id: `e-${id}` }, read: false, read_at: null, created_at: '2026-12-22T15:00:00Z', ...over });
const list = async () => (await getNotifications({ limit: 20, excludeChat: true })).data!;
const get = async (id: string) => (await list()).find((n) => n.id === id)!;
const count = async () => (await getUnreadCount()).data;
/** The app closed and opened again (what it saved on the phone is read back). */
const reload = () => __resetInboxSeenForTest();
const otherDevice = () => { localStorage.clear(); __resetInboxSeenForTest(); };

beforeEach(() => {
  otherDevice();
  Object.assign(srv, { rows: [], fail: false, hold: null, patches: [] });
});

describe('opened is not answered', () => {
  it.each([
    ['an invite', 'event_invite', {}],
    ['a poll', 'rehearsal_poll', { poll_id: 'p1' }],
    ['a new date to answer', 'event_update', { requires_rsvp: true }],
  ])('%s opened: no number holds it, and it still waits for the answer, on every device', async (_n, type, data) => {
    srv.rows = [row('a', type, { data })];
    expect(await count()).toBe(1);
    await markSeen([{ id: 'a', asks: true }], 'opened');
    // App versions from before look at `read` alone: for them it is unread, as it was.
    expect(srv.rows[0].read).toBe(false);
    expect(srv.rows[0].read_at).toBeTruthy();
    for (const again of [() => {}, reload, otherDevice]) {
      again();
      const n = await get('a');
      expect([isNew(n), needsYourAnswer(n), clearAllSplit([n]).clear]).toEqual([false, true, []]);
      expect(await count()).toBe(0);
    }
    await markAsRead('a');
    expect(needsYourAnswer(await get('a'))).toBe(false);
  });

  it('news opened: read', async () => {
    srv.rows = [row('a', 'event_update')];
    await markSeen([{ id: 'a', asks: false }], 'opened');
    expect(srv.rows[0].read).toBe(true);
    expect(await count()).toBe(0);
  });

  it('opened by its push before the list had it: the row says whether it asks for an answer', async () => {
    srv.rows = [row('news', 'event_update'), row('invite', 'event_invite')];
    await markSeen([{ id: 'news' }], 'opened');
    await markSeen([{ id: 'invite' }], 'opened');
    expect(srv.rows.map((r) => r.read)).toEqual([true, false]);
    expect(await count()).toBe(0);
  });

  it('an invite sent twice: a new copy brings the number back, both opened take it away', async () => {
    const data = { event_id: 'gig' };
    srv.rows = [row('new', 'event_invite', { data }), row('first', 'event_invite', { data, read_at: '2026-12-22T14:00:00Z' })];
    expect(isNew((await list())[0])).toBe(true);
    await markSeen([{ id: 'new', asks: true }, { id: 'first', asks: true }], 'opened');
    expect((await list()).map((n) => [isNew(n), needsYourAnswer(n)])).toEqual([[false, true]]);
  });

  it('the push puts the same number on the icon', () => {
    // One rule on the server (309), checked on the same rows as the app's (iconNumber.test.ts).
    const at = sendPush.indexOf('const badgeByUser');
    const code = sendPush.slice(at, sendPush.indexOf('const collapseId', at));
    expect(code).toContain("rpc('bw_icon_numbers', { p_users: tokenUserIds })");
    // A push with nothing unread behind it raises nothing.
    expect(code).toContain('badgeByUser.set(String(row.user_id), row.n)');
    expect(code).not.toMatch(/Math\.max/);
  });
});

describe('the tap stands', () => {
  it('against a list and a count read before it was saved', async () => {
    srv.rows = [row('a', 'event_update')];
    let answer = () => {};
    srv.hold = new Promise((ok) => { answer = ok; });
    const early = list();
    await Promise.resolve();
    srv.hold = null;
    await markSeen([{ id: 'a', asks: false }], 'opened');
    answer();
    expect((await early).every((n) => !isNew(n))).toBe(true);
  });

  it('when its save fails: still opened here, also after a reload, and saved with the next list', async () => {
    srv.rows = [row('news', 'event_update'), row('invite', 'event_invite')];
    srv.fail = true;
    expect((await markSeen([{ id: 'news', asks: false }, { id: 'invite', asks: true }], 'opened')).error).toBeTruthy();
    reload();
    expect((await list()).map(isNew)).toEqual([false, false]);
    expect(await count()).toBe(0);
    expect(srv.rows.map((r) => r.read_at)).toEqual([null, null]);
    srv.fail = false;
    await list();
    await vi.waitFor(() => expect(srv.rows.every((r) => r.read_at)).toBe(true));
    expect(srv.rows.map((r) => r.read)).toEqual([true, false]);
    // Saved: nothing is sent again.
    await list();
    const sent = srv.patches.length;
    await list();
    expect(srv.patches).toHaveLength(sent);
    otherDevice();
    expect(await count()).toBe(0);
  });

  it('an answer whose save failed is not lost to a later look', async () => {
    srv.rows = [row('a', 'event_invite')];
    srv.fail = true;
    await markAsRead('a');
    await markSeen([{ id: 'a', asks: true }], 'opened');
    srv.fail = false;
    expect(needsYourAnswer(await get('a'))).toBe(false);
    await vi.waitFor(() => expect(srv.rows[0].read).toBe(true));
  });
});

describe('two tabs on one computer', () => {
  it("one tab's save leaves the other's unsaved tap on the device", async () => {
    srv.rows = [row('a', 'event_update'), row('b', 'event_update')];
    await list(); // this tab has read what the device holds
    // The other tab: opened 'a', its save failed.
    localStorage.setItem('bw.inboxSeen.me', JSON.stringify([['a', { how: 'opened', at: '2026-12-22T15:01:00Z', asks: false }]]));
    await markSeen([{ id: 'b', asks: false }], 'opened');
    reload();
    expect(isNew(await get('a'))).toBe(false);
    await list();
    expect(srv.rows.every((r) => r.read)).toBe(true);
  });

  it("answered in one tab and not saved: the other tab's opening doesn't take it off the device", async () => {
    srv.rows = [row('i', 'event_invite')];
    await list();
    localStorage.setItem('bw.inboxSeen.me', JSON.stringify([['i', { how: 'done', at: '2026-12-22T15:01:00Z', asks: true }]]));
    await markSeen([{ id: 'i', asks: true }], 'opened');
    reload();
    expect(needsYourAnswer(await get('i'))).toBe(false);
  });
});

/**
 * Dec 27: looking at the list takes the mark off, and nothing else. What the server and the app do with a row
 * "not read" (join the next news to it, replace it, take it back, show its card) goes on: only `read_at` is written.
 */
describe('looked at in the list', () => {
  const look = (rows: Row[]) => markSeen(rows.map((r) => ({ id: r.id, asks: needsYourAnswer(r), how: lookedAs(r) })), 'looked');

  it('out of every number, on every device, in one write', async () => {
    srv.rows = [row('news', 'event_update'), row('files', 'band_files_added'), row('quote', 'quote_accepted'), row('ask', 'event_invite'), row('poll', 'rehearsal_poll')];
    await look(srv.rows as Row[]);
    expect(srv.patches).toHaveLength(1);
    expect(srv.patches[0][0]).toEqual({ read_at: expect.any(String) });
    for (const again of [() => {}, reload, otherDevice]) {
      again();
      expect(await count()).toBe(0);
      expect((await list()).every((n) => !isNew(n))).toBe(true);
    }
  });

  it('`read` stays as it was: questions still ask, the "quote accepted" card still comes', async () => {
    srv.rows = [row('quote', 'quote_accepted', { created_at: new Date().toISOString() }), row('ask', 'event_invite'), row('poll', 'rehearsal_poll'), row('dates', 'rehearsal_proposal'),
      // The join cards come unread first (JoinRequestsPrompt): the same order as before the glance.
      row('join', 'system', { data: { kind: 'join_request' } })];
    await look(srv.rows as Row[]);
    expect(srv.rows.map((r) => r.read)).toEqual([false, false, false, false, false]);
    expect(isFinanceAttention(await get('quote') as never, () => true)).toBe(true);
    for (const id of ['ask', 'poll', 'dates']) expect(needsYourAnswer(await get(id))).toBe(true);
  });

  it('new songs: read, because the server writes the next ones into the row still unread (337), with no number', async () => {
    srv.rows = [row('songs', 'song_added', { data: { kind: 'summary', count: 2 } }), row('one', 'song_added', { data: {} })];
    await look(srv.rows as Row[]);
    expect(srv.rows.map((r) => [r.read, !!r.read_at])).toEqual([[true, true], [false, true]]);
  });

  it('opened after: read, as before; never back to "looked at"', async () => {
    srv.rows = [row('news', 'event_update')];
    await look(srv.rows as Row[]);
    await markSeen([{ id: 'news', asks: false }], 'opened');
    expect(srv.rows[0].read).toBe(true);
    await look([row('news', 'event_update')]);
    expect(srv.rows[0].read).toBe(true);
  });

  it('with no signal: kept here, sent with the next list', async () => {
    srv.rows = [row('news', 'event_update')];
    srv.fail = true;
    await look(srv.rows as Row[]);
    reload();
    expect(isNew(await get('news'))).toBe(false);
    srv.fail = false;
    await list();
    await vi.waitFor(() => expect(srv.rows[0].read_at).toBeTruthy());
    expect(srv.rows[0].read).toBe(false);
  });

  it('something new to say is a row of its own: the number comes back', async () => {
    srv.rows = [row('files', 'band_files_added')];
    await look(srv.rows as Row[]);
    srv.rows = [row('files2', 'band_files_added', { data: { replaces: ['files'] } })];
    expect(await count()).toBe(1);
    expect(isNew(await get('files2'))).toBe(true);
  });
});
