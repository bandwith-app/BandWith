/**
 * Urgent 12-20 #73, review of 15f6cebd9 (LOW 1): a quote with no start time
 * wrote 20:00 on its tentative event, as the title sheet did. No time stays
 * no time (start_time null). Mock as in quoteHoldSync.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const db: Record<string, Row[]> = { quotes: [], events: [], event_members: [] };
// Round 4: another admin confirms the gig between the find and the update.
const race = { confirmAfterFind: false };

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let op: 'select' | 'update' | 'delete' = 'select';
    let patch: Row = {};
    let single = false;
    let returning = false;
    const b: Record<string, any> = {};
    b.select = () => ((returning = op === 'update'), b);
    b.update = (p: Row) => ((op = 'update'), (patch = p), b);
    b.delete = () => ((op = 'delete'), b);
    b.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), b);
    b.in = (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b);
    b.limit = () => b;
    b.maybeSingle = () => ((single = true), b);
    b.then = (ok: (v: unknown) => unknown) => {
      const hit = (db[table] || []).filter((r) => filters.every((f) => f(r)));
      if (op === 'update') hit.forEach((r) => Object.assign(r, patch));
      if (op === 'delete') db[table] = db[table].filter((r) => !hit.includes(r));
      if (table === 'events' && op === 'select' && race.confirmAfterFind) db.events.forEach((r) => (r.status = 'confirmed'));
      const data = op === 'select' ? (single ? hit[0] ?? null : hit.map((r) => ({ ...r }))) : returning ? hit.map((r) => ({ ...r })) : null;
      return Promise.resolve({ data, error: null }).then(ok);
    };
    return b;
  };
  const rpc = async (name: string, args: { p_event_id: string; p_rows: Row[] }) => {
    if (name !== 'bw_save_event_lineup') throw new Error(name);
    for (const r of args.p_rows) {
      const cur = db.event_members.find((m) => m.event_id === args.p_event_id && m.user_id === r.user_id);
      if (cur) Object.assign(cur, { role: r.role, fee: r.fee });
      else db.event_members.push({ event_id: args.p_event_id, ...r });
    }
    return { data: null, error: null };
  };
  const getSafeUser = async () => ({ data: { user: { id: ADMIN } } });
  return { supabase: { from, rpc, auth: { getUser: getSafeUser } }, getSafeUser };
});

const ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const QUOTE = '22222222-2222-4222-8222-222222222222';
const EVENT = '33333333-3333-4333-8333-333333333333';

import * as quotes from '../quotes';

beforeEach(() => {
  race.confirmAfterFind = false;
  db.quotes = [{ id: QUOTE, converted_to_event_id: EVENT }];
  db.events = [{ id: EVENT, status: 'tentative', event_date: '2027-06-12', start_time: null, venue_name: '230 Fifth', fee: 2400 }];
  db.event_members = [];
});

describe('syncQuoteHoldEvent: a quote with no start time', () => {
  it('leaves the event without one (not 20:00)', async () => {
    const res = await quotes.syncQuoteHoldEvent(QUOTE, { eventName: 'Rooftop wedding', eventDate: '2027-06-19', eventTimeStart: '', total: 3100 });
    expect(res.error).toBeNull();
    expect(db.events[0].event_date).toBe('2027-06-19');
    expect(db.events[0].start_time).toBeNull();
  });
});
