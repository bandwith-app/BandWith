import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Final review, Dec 26: what repeats is one row, on its first night, and once that night had passed these
 * lists dropped it. Every list of "to come" has it on its next night (lib/nextNight). Invented band, New York.
 */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ t: {} as Record<string, Record<string, unknown>[]> }));
vi.mock('@/lib/supabase', () => {
  const val = (r: Row, c: string) => c.split('.').reduce<unknown>((o, k) => (o as Row | undefined)?.[k], r);
  const cmp = (c: string, op: string, v: unknown) => (r: Row) => {
    const x = val(r, c) ?? null;
    if (op === 'is') return String(x) === String(v);
    if (x === null) return false;
    if (op === 'eq') return String(x) === String(v);
    if (op === 'neq') return String(x) !== String(v);
    return op === 'gte' ? String(x) >= String(v) : op === 'gt' ? String(x) > String(v) : op === 'lte' ? String(x) <= String(v) : String(x) < String(v);
  };
  const from = (table: string) => {
    let rows = db.t[table] ?? [];
    let one = false;
    const q: Record<string, unknown> = {};
    for (const op of ['select', 'order', 'limit', 'range', 'not']) q[op] = () => q;
    for (const op of ['eq', 'neq', 'is', 'gte', 'gt', 'lte', 'lt']) q[op] = (c: string, v: unknown) => ((rows = rows.filter(cmp(c, op, v))), q);
    q.in = (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(val(r, c)))), q);
    // "a.gte.1,and(b.gte.1,b.lte.2)"
    const parse = (s: string): ((r: Row) => boolean)[] => (s.match(/and\([^)]*\)|[^,]+/g) ?? []).map((x) => {
      if (x.startsWith('and(')) { const all = parse(x.slice(4, -1)); return (r: Row) => all.every((f) => f(r)); }
      const [c, op, ...v] = x.split('.');
      return cmp(c, op, v.join('.'));
    });
    q.or = (s: string) => { const any = parse(s); rows = rows.filter((r) => any.some((f) => f(r))); return q; };
    q.maybeSingle = () => ((one = true), q);
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: one ? rows[0] ?? null : structuredClone(rows), error: null }).then(ok);
    return q;
  };
  return { isDemoMode: false, supabase: { from, rpc: async () => ({ data: [], error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
vi.mock('../eventStage', async (o) => ({ ...(await o<object>()), getEventRider: async () => ({ data: null, error: null }), listEventStages: async (_b: string, ids: string[]) => ({ data: new Map(ids.map((id) => [id, { inputs: [] }])), error: null }) }));
vi.mock('../eventPrivate', async (o) => ({ ...(await o<object>()), attachEventPrivate: async (r: unknown[]) => r, getEventPrivate: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/bandRider', async (o) => ({ ...(await o<object>()), riderChanges: () => ['inputs'] }));

import { listRiderGigs } from '../bandRiders';
import { listGigsToUpdate } from '../bandStage';
import { linkedGigDates as gigDates, listLinkableEvents } from '../contracts';
import { getEventStats, getMemberPersonalStats, getUpcomingEvents } from '../events';
import { listKitGigs } from '../gearKits';
import { listUpcomingGigs } from '../rehearsalSubs';
import { getSongUsage, getUpcomingGigsForSetlists } from '../songs';
import { gigMovedTo, gigOnNight } from '@/lib/contractForm';

const RULE = { frequency: 'weekly', interval: 1 };
const gig = (id: string, event_date: string, more: Row = {}): Row => ({ id, band_id: 'b1', title: id, event_type: 'gig', status: 'confirmed', event_date, start_time: '20:00', end_time: '23:00', setlist_id: 'sl1', ...more });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-09T12:00:00') });
  db.t = {
    events: [
      gig('Harbor Gala', '2027-01-30'),
      gig('Tuesdays', '2026-12-01', { is_recurring: true, recurrence_rule: { ...RULE, skip_dates: ['2027-01-12'] } }),
      gig('Old residency', '2026-10-06', { is_recurring: true, recurrence_rule: { ...RULE, until: '2026-12-15' } }),
      gig('Played', '2027-01-02'),
      gig('Off', '2026-12-02', { status: 'cancelled', is_recurring: true, recurrence_rule: RULE }),
    ],
    setlist_songs: [{ song_id: 's1', setlist_id: 'sl1', setlist: { name: 'Main set' } }],
  };
  return () => { vi.useRealTimers(); };
});
const both = ['Tuesdays 2027-01-19', 'Harbor Gala 2027-01-30'];

describe('what repeats is in every list on its next night; ended or called off, in none', () => {
  it('Riders & stage', async () => {
    expect((await listRiderGigs('b1')).data.map((g) => `${g.title} ${g.date}`)).toEqual(both);
  });
  it('Gear: the next gig, "Use for a gig", what a delete names', async () => {
    expect((await listKitGigs('b1')).data!.map((g) => `${g.title} ${g.date}`)).toEqual(both);
  });
  it('a new contract', async () => {
    expect((await listLinkableEvents('b1')).map((g) => `${g.title} ${g.event_date}`)).toEqual(both);
  });
  it('the band rider changed: the gigs to update', async () => {
    expect((await listGigsToUpdate('b1', { stage: {} } as never)).data.map((g) => `${g.title} ${g.date}`)).toEqual(both);
  });
  it('a song or a setlist to delete', async () => {
    expect((await getUpcomingGigsForSetlists(['sl1'])).data!.map((g) => `${g.title} ${g.date}`)).toEqual(both);
    expect((await getSongUsage('s1'))!.gigs.map((g) => g.title)).toEqual(['Tuesdays', 'Harbor Gala']);
  });
  it('New rehearsal, "For a gig"', async () => {
    expect((await listUpcomingGigs('b1')).data.map((g) => `${g.title} ${g.date}`)).toEqual(both);
  });
  it('a member’s own count', async () => {
    db.t.event_members = (db.t.events as Row[]).map((e) => ({ event_id: e.id, user_id: 'me', status: 'confirmed', events: e }));
    expect((await getMemberPersonalStats('b1', 'me')).data).toMatchObject({ confirmedCount: 2 });
  });
  it('Home before the calendar is read, and the counts: each once', async () => {
    expect((await getUpcomingEvents('b1')).data!.map((e) => `${e.title} ${e.event_date}`)).toEqual(both);
    const { data } = await getEventStats('b1');
    expect(data).toMatchObject({ upcomingEvents: 2, confirmedEvents: 2 });
    // The year's gigs are the rows of the year, as before.
    expect(data!.totalEvents).toBe(2);
  });
});

describe('a show still on past midnight', () => {
  it('is in the lists until it ends', async () => {
    db.t.events = [gig('Late show', '2027-01-08', { start_time: '22:00', end_time: '01:30' })];
    vi.setSystemTime(new Date('2027-01-09T00:30:00'));
    expect((await listKitGigs('b1')).data).toHaveLength(1);
    expect((await listRiderGigs('b1')).data).toHaveLength(1);
    expect((await listUpcomingGigs('b1')).data).toHaveLength(1);
    vi.setSystemTime(new Date('2027-01-09T02:00:00'));
    expect((await listUpcomingGigs('b1')).data).toEqual([]);
  });
});

describe('a contract for one night of a gig that repeats', () => {
  const doc = (event_date: string) => ({ event_id: 'Tuesdays', event_date });
  it('its gig has not moved: that night is one of its own; a day it is not on, it has', async () => {
    const dates = await gigDates(['Tuesdays', 'Harbor Gala']);
    expect(gigMovedTo(doc('2027-01-19'), dates)).toBeNull();
    expect(gigMovedTo(doc('2027-02-02'), dates)).toBeNull();
    expect(gigMovedTo(doc('2027-01-20'), dates)).toBe('2027-01-19');
    expect(gigMovedTo({ event_id: 'Harbor Gala', event_date: '2027-01-29' }, dates)).toBe('2027-01-30');
  });
  it('the gig read again is on the contract’s own night', async () => {
    const [g] = await listLinkableEvents('b1');
    expect(gigOnNight(g, '2027-02-02').event_date).toBe('2027-02-02');
    expect(gigOnNight(g, '2027-02-03').event_date).toBe('2027-01-19');
  });
});
