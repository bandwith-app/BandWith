/**
 * Plan F3: the demo shows payouts with how and when (the Hudson Valley
 * Wedding has some musicians paid by Zelle and cash), and its client answers
 * the 207 functions like the database.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { buildSeed, DEMO_USER } from '../seed';
import { PAYOUT_METHODS } from '@/lib/payouts';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

describe('demo seed: payouts say how and when', () => {
  const seed = buildSeed();
  const wedding = seed.events.find((e) => e.title === 'Hudson Valley Wedding')!;
  const lineup = seed.event_members.filter((m) => m.event_id === wedding.id);

  it('the wedding has some musicians paid, with a method and a date, and some still pending', () => {
    const paid = lineup.filter((m) => m.paid_at);
    expect(paid.length).toBeGreaterThanOrEqual(2);
    expect(paid.length).toBeLessThan(lineup.length);
    for (const m of paid) {
      expect(PAYOUT_METHODS).toContain(m.paid_method);
      expect(m.paid_on).toMatch(ISO_DAY);
    }
    expect(new Set(paid.map((m) => m.paid_method)).size).toBeGreaterThanOrEqual(2);
    expect(paid.some((m) => m.paid_note)).toBe(true);
  });

  it('unpaid rows carry no method, date or note', () => {
    for (const m of seed.event_members.filter((r) => !r.paid_at)) expect([m.paid_method ?? null, m.paid_on ?? null, m.paid_note ?? null]).toEqual([null, null, null]);
  });

  it('a payout is never dated after today', () => {
    const today = new Date();
    const now = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    for (const m of seed.event_members.filter((r) => r.paid_on)) expect(m.paid_on <= now).toBe(true);
  });
});

describe('demo client: payouts (207)', () => {
  let c: any;
  let weddingId: string;
  let me: string;
  let sam: string;
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    weddingId = (await c.from('events').select('id').eq('title', 'Hudson Valley Wedding').single()).data.id;
    me = DEMO_USER.id;
    sam = (await c.from('profiles').select('id').eq('full_name', 'Sam O.').single()).data.id;
  });

  it('reads method, date and note with the fee', async () => {
    const { data } = await c.rpc('bw_event_member_payouts', { p_event_ids: [weddingId] });
    expect(data).toHaveLength(5);
    expect(data.filter((r: any) => r.paid_method).length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(data[0]).sort()).toEqual(['event_id', 'fee', 'paid_at', 'paid_method', 'paid_note', 'paid_on', 'user_id']);
  });

  it('marks one paid with how and when, corrects it, and clears it when unmarked', async () => {
    const set = (paid: boolean, m: string | null, on: string | null, note: string | null) =>
      c.rpc('bw_set_member_payout', { p_event_id: weddingId, p_user_id: sam, p_paid: paid, p_method: m, p_paid_on: on, p_note: note });
    const first = (await set(true, 'check', '2026-11-30', ' Check #1042 ')).data[0];
    expect(first).toMatchObject({ user_id: sam, paid_method: 'check', paid_on: '2026-11-30', paid_note: 'Check #1042' });
    const again = (await set(true, 'cash', '2026-11-29', null)).data[0];
    expect(again).toMatchObject({ paid_method: 'cash', paid_on: '2026-11-29', paid_note: null, paid_at: first.paid_at });
    expect((await set(false, null, null, null)).data[0]).toMatchObject({ paid_at: null, paid_method: null, paid_on: null, paid_note: null });
    expect((await set(true, 'gold', null, null)).error).toBeTruthy();
  });

  it('mark all pays who is owed with one method and date, and leaves the paid ones', async () => {
    const before = (await c.rpc('bw_event_member_payouts', { p_event_ids: [weddingId] })).data;
    const wasPaid = before.filter((r: any) => r.paid_at);
    const { data } = await c.rpc('bw_mark_event_payouts', { p_event_id: weddingId, p_method: 'venmo', p_paid_on: '2026-11-30', p_note: null });
    expect(data).toHaveLength(5 - wasPaid.length);
    expect(data.every((r: any) => r.paid_method === 'venmo' && r.paid_on === '2026-11-30')).toBe(true);
    const after = (await c.rpc('bw_event_member_payouts', { p_event_ids: [weddingId] })).data;
    for (const w of wasPaid) expect(after.find((r: any) => r.user_id === w.user_id).paid_method).toBe(w.paid_method);
  });

  it("an older app's unmark (093) clears the details too", async () => {
    const paid = (await c.rpc('bw_event_member_payouts', { p_event_ids: [weddingId] })).data.find((r: any) => r.paid_method);
    await c.rpc('bw_set_member_paid', { p_event_id: weddingId, p_user_id: paid.user_id, p_paid: false });
    const now = (await c.rpc('bw_event_member_payouts', { p_event_ids: [weddingId] })).data.find((r: any) => r.user_id === paid.user_id);
    expect(now).toMatchObject({ paid_at: null, paid_method: null, paid_on: null, paid_note: null });
  });

  it('a statement lists the gigs of one musician in the period, by date, without rehearsals', async () => {
    const year = new Date().getFullYear();
    const band = (await c.from('bands').select('id').limit(1)).data[0].id;
    const { data } = await c.rpc('bw_member_statement', { p_band_id: band, p_user_id: me, p_from: `${year - 1}-01-01`, p_to: `${year + 1}-12-31` });
    const titles = data.map((r: any) => r.title);
    expect(titles).toContain('Hudson Valley Wedding');
    expect(titles).toContain('Private party — Montauk');
    expect(titles).not.toContain('Weekly rehearsal');
    // Tentative gig, answer still pending: not booked.
    expect(titles).not.toContain('Jazz Club Night');
    expect([...data].sort((a: any, b: any) => a.event_date.localeCompare(b.event_date))).toEqual(data);
    const montauk = data.find((r: any) => r.title === 'Private party — Montauk');
    expect(montauk).toMatchObject({ fee: 300, venue: 'Dune House' });
    expect(PAYOUT_METHODS).toContain(montauk.paid_method);
    expect(montauk.paid_on).toMatch(ISO_DAY);
    const none = await c.rpc('bw_member_statement', { p_band_id: band, p_user_id: me, p_from: '2001-01-01', p_to: '2001-12-31' });
    expect(none.data).toEqual([]);
  });
});
