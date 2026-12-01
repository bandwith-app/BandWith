/**
 * Plan F3: payouts with how and when go through the 207 functions, and keep
 * working on a database that does not have them yet (093 / 186 / 178).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpcResults: Record<string, { data: unknown; error: unknown }> = {};
const rpcCalls: Array<[string, unknown]> = [];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => {
      rpcCalls.push([fn, args]);
      return Promise.resolve(rpcResults[fn] ?? { data: null, error: null });
    },
  },
}));

import { getEventMemberPayouts, getMemberStatement, markEventPayouts, setMemberPayout } from '../payouts';

const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };

beforeEach(() => {
  for (const k of Object.keys(rpcResults)) delete rpcResults[k];
  rpcCalls.length = 0;
});

describe('reading the payouts of a gig', () => {
  it('method, date and note come with the fee', async () => {
    rpcResults.bw_event_member_payouts = {
      data: [{ event_id: 'e1', user_id: 'u1', fee: '250.00', paid_at: '2026-11-28T20:00:00Z', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: 'Sent after the gig' }],
      error: null,
    };
    const res = await getEventMemberPayouts(['e1']);
    expect(rpcCalls[0]).toEqual(['bw_event_member_payouts', { p_event_ids: ['e1'] }]);
    expect(res).toEqual({
      data: [{ event_id: 'e1', user_id: 'u1', fee: 250, paid_at: '2026-11-28T20:00:00Z', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: 'Sent after the gig' }],
      error: null,
      detailsSupported: true,
    });
  });

  it('a database before 207: the fees still load, without details', async () => {
    rpcResults.bw_event_member_payouts = missing;
    rpcResults.bw_event_member_money = { data: [{ event_id: 'e1', user_id: 'u1', fee: 250, paid_at: null }], error: null };
    const res = await getEventMemberPayouts(['e1']);
    expect(res.detailsSupported).toBe(false);
    expect(res.data).toEqual([{ event_id: 'e1', user_id: 'u1', fee: 250, paid_at: null, paid_method: null, paid_on: null, paid_note: null }]);
  });

  it('an unknown method from the server is shown as none', async () => {
    rpcResults.bw_event_member_payouts = { data: [{ event_id: 'e1', user_id: 'u1', fee: 1, paid_at: 'x', paid_method: 'gold', paid_on: null, paid_note: null }], error: null };
    expect((await getEventMemberPayouts(['e1'])).data[0].paid_method).toBeNull();
  });
});

describe('marking paid', () => {
  it('one musician: method, date and note', async () => {
    rpcResults.bw_set_member_payout = { data: [{ user_id: 'u1', paid_at: 'T', paid_method: 'venmo', paid_on: '2026-11-29', paid_note: null }], error: null };
    const res = await setMemberPayout('e1', 'u1', true, { method: 'venmo', paidOn: '2026-11-29', note: '  ' });
    expect(rpcCalls[0]).toEqual(['bw_set_member_payout', { p_event_id: 'e1', p_user_id: 'u1', p_paid: true, p_method: 'venmo', p_paid_on: '2026-11-29', p_note: null }]);
    expect(res.data).toEqual({ user_id: 'u1', paid_at: 'T', paid_method: 'venmo', paid_on: '2026-11-29', paid_note: null });
  });

  it('not paid sends no details', async () => {
    rpcResults.bw_set_member_payout = { data: [{ user_id: 'u1', paid_at: null, paid_method: null, paid_on: null, paid_note: null }], error: null };
    await setMemberPayout('e1', 'u1', false, { method: 'cash', paidOn: '2026-11-29', note: 'x' });
    expect(rpcCalls[0][1]).toEqual({ p_event_id: 'e1', p_user_id: 'u1', p_paid: false, p_method: null, p_paid_on: null, p_note: null });
  });

  it('a database before 207 still marks paid (093)', async () => {
    rpcResults.bw_set_member_payout = missing;
    rpcResults.bw_set_member_paid = { data: [{ user_id: 'u1', paid_at: 'T' }], error: null };
    const res = await setMemberPayout('e1', 'u1', true, { method: 'cash', paidOn: '2026-11-29', note: null });
    expect(rpcCalls[1]).toEqual(['bw_set_member_paid', { p_event_id: 'e1', p_user_id: 'u1', p_paid: true }]);
    expect(res.data).toEqual({ user_id: 'u1', paid_at: 'T', paid_method: null, paid_on: null, paid_note: null });
  });

  it('everyone owed, one method and date', async () => {
    rpcResults.bw_mark_event_payouts = { data: [{ user_id: 'u1', paid_at: 'T', paid_method: 'check', paid_on: '2026-11-30', paid_note: null }], error: null };
    const res = await markEventPayouts('e1', { method: 'check', paidOn: '2026-11-30', note: null });
    expect(rpcCalls[0]).toEqual(['bw_mark_event_payouts', { p_event_id: 'e1', p_method: 'check', p_paid_on: '2026-11-30', p_note: null }]);
    expect(res.data).toHaveLength(1);
  });

  it('everyone owed on a database before 207 (186)', async () => {
    rpcResults.bw_mark_event_payouts = missing;
    rpcResults.bw_mark_event_paid = { data: [{ user_id: 'u1', paid_at: 'T' }], error: null };
    const res = await markEventPayouts('e1', { method: 'check', paidOn: '2026-11-30', note: null });
    expect(res.data).toEqual([{ user_id: 'u1', paid_at: 'T', paid_method: null, paid_on: null, paid_note: null }]);
  });

  it('a refusal is an error, not a fallback', async () => {
    rpcResults.bw_set_member_payout = { data: null, error: { code: '42501', message: 'Only band admins can mark payouts' } };
    const res = await setMemberPayout('e1', 'u1', true, { method: 'cash', paidOn: null, note: null });
    expect(res.error?.message).toMatch(/admins/);
    expect(rpcCalls).toHaveLength(1);
  });
});

describe('a musician statement', () => {
  it('asks for one musician and one period', async () => {
    rpcResults.bw_member_statement = {
      data: [{ event_id: 'e1', title: 'Hudson Valley Wedding', event_date: '2026-12-06', venue: 'Glenwood Manor', fee: '250.00', paid_at: 'T', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: null }],
      error: null,
    };
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(rpcCalls[0]).toEqual(['bw_member_statement', { p_band_id: 'b1', p_user_id: 'u1', p_from: '2026-01-01', p_to: '2026-12-31' }]);
    expect(res.data).toEqual([{ eventId: 'e1', title: 'Hudson Valley Wedding', date: '2026-12-06', venue: 'Glenwood Manor', fee: 250, paidAt: 'T', method: 'zelle', paidOn: '2026-11-28', note: null }]);
  });

  it('says so when the database has no statements yet', async () => {
    rpcResults.bw_member_statement = missing;
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(res.data).toEqual([]);
    expect(res.unavailable).toBe(true);
  });
});
