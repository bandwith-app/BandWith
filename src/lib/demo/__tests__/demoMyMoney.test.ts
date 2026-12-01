/**
 * Plan F4: the demo member has a "My money" history, and as a member the
 * demo answers like the database: only their own line.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { DEMO_USER } from '../seed';
import { statementStatus } from '@/lib/payouts';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = iso(new Date());
const span = { p_from: `${new Date().getFullYear() - 1}-01-01`, p_to: `${new Date().getFullYear() + 1}-12-31` };

describe('demo: My money', () => {
  let c: any;
  let band: string;
  let marta: string;
  let weddingId: string;
  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    band = (await c.from('bands').select('id').limit(1)).data[0].id;
    marta = (await c.from('profiles').select('id').eq('full_name', 'Marta C.').single()).data.id;
    weddingId = (await c.from('events').select('id').eq('title', 'Hudson Valley Wedding').single()).data.id;
  });

  it('the demo user has a history: a gig paid (how and when), one due, some coming up', async () => {
    const { data } = await c.rpc('bw_member_statement', { p_band_id: band, p_user_id: DEMO_USER.id, ...span });
    const by = (s: string) => data.filter((r: any) => statementStatus({ paidAt: r.paid_at, date: r.event_date }, today) === s);
    expect(by('paid').length).toBeGreaterThanOrEqual(1);
    expect(by('paid')[0].paid_method).toBeTruthy();
    expect(by('paid')[0].paid_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(by('due').length).toBeGreaterThanOrEqual(1);
    expect(by('upcoming').length).toBeGreaterThanOrEqual(2);
    expect(data.every((r: any) => r.fee === 300)).toBe(true);
  });

  it('privacy: as a member, only their own line', async () => {
    // The demo user becomes a plain member of the band.
    const me = (await c.from('band_members').select('*').eq('band_id', band).eq('user_id', DEMO_USER.id).single()).data;
    await c.from('band_members').update({ role: 'member' }).eq('id', me.id);

    const mine = (await c.rpc('bw_member_statement', { p_band_id: band, p_user_id: DEMO_USER.id, ...span })).data;
    expect(mine.length).toBeGreaterThan(0);
    const other = (await c.rpc('bw_member_statement', { p_band_id: band, p_user_id: marta, ...span })).data;
    expect(other).toEqual([]);

    const payouts = (await c.rpc('bw_event_member_payouts', { p_event_ids: [weddingId] })).data;
    expect(payouts).toHaveLength(1);
    expect(payouts[0].user_id).toBe(DEMO_USER.id);
    const all = (await c.rpc('bw_event_member_payouts', {})).data;
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((r: any) => r.user_id === DEMO_USER.id)).toBe(true);

    // And cannot mark anyone paid.
    const set = await c.rpc('bw_set_member_payout', { p_event_id: weddingId, p_user_id: DEMO_USER.id, p_paid: true, p_method: 'cash', p_paid_on: null, p_note: null });
    expect(set.error).toBeTruthy();
    const markAll = await c.rpc('bw_mark_event_payouts', { p_event_id: weddingId, p_method: 'cash', p_paid_on: null, p_note: null });
    expect(markAll.error).toBeTruthy();
  });
});
