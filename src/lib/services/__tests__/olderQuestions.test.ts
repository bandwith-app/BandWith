/**
 * Review of e6075bd67 (Dec 27). The list is the latest 20, plus the older ones still to do.
 * 1. A question looked at for a second stays in it until it is answered, whatever kind it is: the kinds asked for
 *    are the ones rowState can ask with (QUESTION_KINDS), so the two can't part.
 * 2. "New songs" seen offline: the server writes the next songs into the same row (337, created_at = now()), and what
 *    was seen before must not mark those as read.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Row = Record<string, any>;
const srv = vi.hoisted(() => ({ rows: [] as Record<string, any>[], fail: false }));
vi.mock('@/lib/supabase', () => {
  const col = (r: Row, c: string) => (c.includes('->>') ? r[c.split('->>')[0]]?.[c.split('->>')[1]] : r[c]);
  /** PostgREST's or=(a.op.b,...), the three operators used here. */
  const clause = (s: string) => {
    const [, c, op, v] = /^(.+?)\.(is|in|eq)\.(.+)$/.exec(s)!;
    if (op === 'is') return (r: Row) => (col(r, c) ?? null) === null && v === 'null';
    if (op === 'in') return (r: Row) => v.slice(1, -1).split(',').includes(String(col(r, c)));
    return (r: Row) => String(col(r, c)) === v;
  };
  const from = () => {
    const tests: ((r: Row) => boolean)[] = [];
    let lim = Infinity;
    let patch: Row | null = null;
    const q: any = {
      select: () => q, not: () => q, order: () => q,
      update: (p: Row) => { patch = p; return q; },
      eq: (c: string, v: unknown) => { tests.push((r) => col(r, c) === v); return q; },
      neq: (c: string, v: unknown) => { tests.push((r) => col(r, c) !== v); return q; },
      is: (c: string, v: unknown) => { tests.push((r) => (col(r, c) ?? null) === v); return q; },
      in: (c: string, v: unknown[]) => { tests.push((r) => v.includes(col(r, c))); return q; },
      lte: (c: string, v: string) => { tests.push((r) => r[c] <= v); return q; },
      or: (s: string) => { const any = s.match(/[^,(]+(?:\([^)]*\))?/g)!.map(clause); tests.push((r) => any.some((t) => t(r))); return q; },
      limit: (n: number) => { lim = n; return q; },
      then: (ok: (v: unknown) => unknown) => {
        if (patch && srv.fail) return Promise.resolve({ data: null, error: new Error('Failed to fetch') }).then(ok);
        const hits = srv.rows.filter((r) => tests.every((t) => t(r))).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, lim);
        if (patch) hits.forEach((r) => Object.assign(r, patch));
        return Promise.resolve({ data: patch ? null : hits.map((r) => ({ ...r })), error: null }).then(ok);
      },
    };
    return q;
  };
  return { supabase: { from }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});

import { getNotifications, markSeen } from '../notifications';
import { asks, rowState } from '@/lib/inboxAsk';
import { asksAnswer, heldAt, isNew, lookedAs, QUESTION_KINDS } from '@/lib/inboxClear';
import { __resetInboxSeenForTest } from '@/lib/inboxSeen';

const at = (i: number) => new Date(Date.UTC(2026, 11, 1, 10, i)).toISOString();
const row = (id: string, type: string, i: number, data: Row = {}): Row => ({ id, user_id: 'me', type, title: id, body: '', data, read: false, read_at: null, created_at: at(i) });
const newer = () => Array.from({ length: 20 }, (_, i) => row(`n${i}`, 'member_joined', i + 2));
const list = async () => (await getNotifications({ limit: 20, excludeChat: true, withOlderUnread: 100 })).data!;
const look = (r: any) => markSeen([{ id: r.id, asks: asksAnswer(r), how: lookedAs(r), held: heldAt(r) }], 'looked');

beforeEach(() => {
  localStorage.clear();
  __resetInboxSeenForTest();
  Object.assign(srv, { rows: [], fail: false });
});

/** What this phone knows, for each to ask. */
const facts = { userId: 'me', today: '2026-12-27', event: { date: '2027-03-01' }, hold: { eventId: 'e' } as never };
const question = (kind: (typeof QUESTION_KINDS)[number]) =>
  'type' in kind ? row('q', kind.type, 1, { event_id: 'e', poll_id: 'p' }) : row('q', 'event_update', 1, { event_id: 'e', [kind.key]: kind.is });

describe('a question looked at, with 20 newer notices', () => {
  it.each(QUESTION_KINDS.map((k) => ['type' in k ? k.type : `${k.key}: ${k.is}`, k] as const))('%s: still in the list, still asked', async (_n, kind) => {
    srv.rows = [question(kind), ...newer()];
    const q = (await list()).find((r) => r.id === 'q')!;
    expect(asks(rowState(q, facts))).toBe(true);
    await look(q);
    const after = (await list()).find((r) => r.id === 'q')!;
    expect(isNew(after)).toBe(false);
    expect(asks(rowState(after, facts))).toBe(true);
  });

  it('the ones there were when this was written: none may leave the list by mistake', () => {
    expect(QUESTION_KINDS.map((k) => ('type' in k ? k.type : k.is))).toEqual(
      expect.arrayContaining(['event_invite', 'rehearsal_poll', 'rehearsal_proposal', 'date_hold', 'date_hold_changed', 'date_changed_declined', true]),
    );
  });

  it('news looked at leaves with its age; an accepted quote stays (its card)', async () => {
    srv.rows = [row('news', 'event_update', 1), row('quote', 'quote_accepted', 1), ...newer()];
    for (const r of [...srv.rows].slice(0, 2)) await look(r);
    const ids = (await list()).map((r) => r.id);
    expect(ids).not.toContain('news');
    expect(ids).toContain('quote');
  });
});

describe('new songs seen offline, and more joined to the row before it was saved', () => {
  const songs = () => row('songs', 'song_added', 1, { kind: 'summary', count: 2, song_ids: ['a', 'b'] });
  const joined = () => Object.assign(srv.rows[0], { data: { kind: 'summary', count: 3, song_ids: ['a', 'b', 'c'] }, created_at: at(30) });

  it('nothing is written on the songs nobody saw: they are new, also after a reload', async () => {
    srv.rows = [songs()];
    srv.fail = true;
    await look((await list())[0]);
    expect(isNew((await list())[0])).toBe(false);
    joined();
    srv.fail = false;
    for (let i = 0; i < 3; i++) {
      __resetInboxSeenForTest();
      expect(isNew((await list())[0])).toBe(true);
    }
    expect([srv.rows[0].read, srv.rows[0].read_at]).toEqual([false, null]);
  });

  it('those seen in their turn are read', async () => {
    srv.rows = [songs()];
    srv.fail = true;
    await look((await list())[0]);
    joined();
    await look(srv.rows[0]);
    srv.fail = false;
    await list();
    await vi.waitFor(() => expect(srv.rows[0].read).toBe(true));
    expect(isNew((await list())[0])).toBe(false);
  });

  it('nothing joined: read once the signal is back', async () => {
    srv.rows = [songs()];
    srv.fail = true;
    await look((await list())[0]);
    srv.fail = false;
    await list();
    await vi.waitFor(() => expect(srv.rows[0].read).toBe(true));
  });
});
