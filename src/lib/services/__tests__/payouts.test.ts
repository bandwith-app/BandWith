/**
 * Plan F3: payouts with how and when go through the 207 functions, and keep
 * working on a database that does not have them yet (093 / 186 / 178).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpcResults: Record<string, { data: unknown; error: unknown }> = {};
const rpcCalls: Array<[string, unknown]> = [];

const tableResult: { value: { data: unknown; error: unknown } } = { value: { data: null, error: null } };
const tableCalls: unknown[][] = [];
const inResult: { value: { data: unknown; error: unknown } } = { value: { data: [], error: null } };

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => {
      rpcCalls.push([fn, args]);
      return Promise.resolve(rpcResults[fn] ?? { data: null, error: null });
    },
    // member_payout_prefs (221): from(...).select(...).eq(...).maybeSingle()
    from: (name: string) => ({
      select: (cols: string) => ({
        // events (final total audit #4): from('events').select('id, currency').in('id', ids)
        in: (col: string, v: string[]) => {
          tableCalls.push([name, cols, col, v]);
          return Promise.resolve(inResult.value);
        },
        eq: (col: string, v: string) => ({
          maybeSingle: () => {
            tableCalls.push([name, cols, col, v]);
            return Promise.resolve(tableResult.value);
          },
        }),
      }),
    }),
  },
}));

import {
  closeUnconfirmedPayout,
  confirmPayoutReceived,
  getEventMemberPayouts,
  getEventPayoutPrefs,
  getMemberStatement,
  getMyPayoutPref,
  getPayoutReceipts,
  isSharesLocked,
  isTooEarlyToClose,
  markEventPayouts,
  payEventMembers,
  payMember,
  setMemberPayout,
  setMyPayoutPref,
} from '../payouts';

const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };

beforeEach(() => {
  for (const k of Object.keys(rpcResults)) delete rpcResults[k];
  rpcCalls.length = 0;
  tableCalls.length = 0;
  tableResult.value = { data: null, error: null };
  inResult.value = { data: [], error: null };
});

describe('reading the payouts of a gig', () => {
  it('method, date and note come with the fee', async () => {
    rpcResults.bw_event_member_payouts = {
      data: [{ event_id: 'e1', user_id: 'u1', fee: '250.00', paid_at: '2026-11-28T20:00:00Z', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: 'Sent after the gig' }],
      error: null,
    };
    // A database with 207 and not 221 yet: no receipts, paid is closed as it was.
    rpcResults.bw_payout_receipts = missing;
    const res = await getEventMemberPayouts(['e1']);
    expect(rpcCalls[0]).toEqual(['bw_event_member_payouts', { p_event_ids: ['e1'] }]);
    expect(res).toEqual({
      data: [{
        event_id: 'e1', user_id: 'u1', fee: 250, paid_at: '2026-11-28T20:00:00Z', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: 'Sent after the gig',
        received_at: '2026-11-28T20:00:00Z', received_by_member: false, closed_by_admin: false,
      }],
      error: null,
      detailsSupported: true,
      receiptsSupported: false,
    });
  });

  it('a database before 207: the fees still load, without details', async () => {
    rpcResults.bw_event_member_payouts = missing;
    rpcResults.bw_event_member_money = { data: [{ event_id: 'e1', user_id: 'u1', fee: 250, paid_at: null }], error: null };
    const res = await getEventMemberPayouts(['e1']);
    expect(res.detailsSupported).toBe(false);
    expect(res.receiptsSupported).toBe(false);
    expect(res.data).toEqual([{ event_id: 'e1', user_id: 'u1', fee: 250, paid_at: null, paid_method: null, paid_on: null, paid_note: null, received_at: null, received_by_member: false, closed_by_admin: false }]);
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
    rpcResults.bw_payout_receipts = missing;
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(rpcCalls[0]).toEqual(['bw_member_statement', { p_band_id: 'b1', p_user_id: 'u1', p_from: '2026-01-01', p_to: '2026-12-31' }]);
    expect(res.data).toEqual([{ eventId: 'e1', title: 'Hudson Valley Wedding', date: '2026-12-06', venue: 'Glenwood Manor', fee: 250, paidAt: 'T', method: 'zelle', paidOn: '2026-11-28', note: null }]);
  });

  // Final total audit #4: each gig says the currency its fee is in.
  it('each gig comes with its own currency', async () => {
    rpcResults.bw_member_statement = {
      data: [
        { event_id: 'e1', title: 'Hudson Valley Wedding', event_date: '2026-12-06', venue: null, fee: 300, paid_at: null },
        { event_id: 'e2', title: 'Brooklyn Bowl', event_date: '2026-12-08', venue: null, fee: 200, paid_at: null },
      ],
      error: null,
    };
    rpcResults.bw_payout_receipts = missing;
    inResult.value = { data: [{ id: 'e1', currency: 'eur' }, { id: 'e2', currency: 'USD' }], error: null };
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(tableCalls).toContainEqual(['events', 'id, currency, status', 'id', ['e1', 'e2']]);
    expect(res.error).toBeNull();
    expect(res.data.map((r) => [r.eventId, r.currency])).toEqual([['e1', 'EUR'], ['e2', 'USD']]);
  });

  it('a failed currency read fails the statement (no mixed totals)', async () => {
    rpcResults.bw_member_statement = { data: [{ event_id: 'e1', title: 'Gig', event_date: '2026-12-06', venue: null, fee: 300, paid_at: null }], error: null };
    rpcResults.bw_payout_receipts = missing;
    inResult.value = { data: null, error: { message: 'network' } };
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(res.error).toBeTruthy();
    expect(res.data).toEqual([]);
  });

  it('says so when the database has no statements yet', async () => {
    rpcResults.bw_member_statement = missing;
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(res.data).toEqual([]);
    expect(res.unavailable).toBe(true);
  });
});

/**
 * M1 (migration 221): a payout is "sent" until the member confirms it; the
 * shares are locked until the client has paid in full; a person's payout
 * preference is their own.
 */
describe('receipts (221)', () => {
  const paidRow = { event_id: 'e1', user_id: 'u1', fee: 250, paid_at: 'T1', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: null };

  it('paid but not confirmed → open; confirmed → closed, and by whom', async () => {
    rpcResults.bw_event_member_payouts = { data: [paidRow, { ...paidRow, user_id: 'u2' }, { ...paidRow, user_id: 'u3' }, { ...paidRow, user_id: 'u4', paid_at: null }, { ...paidRow, user_id: 'u5' }], error: null };
    rpcResults.bw_payout_receipts = {
      data: [
        { event_id: 'e1', user_id: 'u2', received_at: 'R2', by_member: true },
        { event_id: 'e1', user_id: 'u3', received_at: 'R3', by_member: false },
        // A receipt without a payout counts for nothing.
        { event_id: 'e1', user_id: 'u4', received_at: 'R4', by_member: true },
        // Closed by an admin after 30 days: closed, and not by the musician.
        { event_id: 'e1', user_id: 'u5', received_at: 'R5', by_member: false, by_admin: true },
      ],
      error: null,
    };
    const res = await getEventMemberPayouts(['e1']);
    expect(res.receiptsSupported).toBe(true);
    expect(res.data.map((r) => [r.user_id, r.received_at, r.received_by_member, r.closed_by_admin])).toEqual([
      ['u1', null, false, false],
      ['u2', 'R2', true, false],
      ['u3', 'R3', false, false],
      ['u4', null, false, false],
      ['u5', 'R5', false, true],
    ]);
    expect(rpcCalls.find((c) => c[0] === 'bw_payout_receipts')?.[1]).toEqual({ p_event_ids: ['e1'] });
  });

  it('receipts that cannot be read fail the whole read: sent is never shown as confirmed', async () => {
    rpcResults.bw_event_member_payouts = { data: [paidRow], error: null };
    rpcResults.bw_payout_receipts = { data: null, error: { code: '500', message: 'boom' } };
    const res = await getEventMemberPayouts(['e1']);
    expect(res.error).toBeTruthy();
    expect(res.data).toEqual([]);
  });

  it('a statement: paid = confirmed, and only this musician’s receipts count', async () => {
    rpcResults.bw_member_statement = {
      data: [
        { event_id: 'e1', title: 'A', event_date: '2026-11-01', venue: null, fee: 250, paid_at: 'T', paid_method: 'zelle', paid_on: '2026-11-02', paid_note: null },
        { event_id: 'e2', title: 'B', event_date: '2026-11-08', venue: null, fee: 250, paid_at: 'T', paid_method: 'cash', paid_on: '2026-11-09', paid_note: null },
        { event_id: 'e3', title: 'C', event_date: '2026-11-15', venue: null, fee: 250, paid_at: null, paid_method: null, paid_on: null, paid_note: null },
        { event_id: 'e4', title: 'D', event_date: '2026-09-15', venue: null, fee: 250, paid_at: 'T', paid_method: 'check', paid_on: '2026-09-16', paid_note: null },
      ],
      error: null,
    };
    rpcResults.bw_payout_receipts = {
      data: [
        { event_id: 'e1', user_id: 'u1', received_at: 'R1', by_member: true },
        // An admin also gets the other musicians' receipts of the gig: not this one's.
        { event_id: 'e2', user_id: 'someone-else', received_at: 'RX', by_member: true },
        { event_id: 'e4', user_id: 'u1', received_at: 'R4', by_member: false, by_admin: true },
      ],
      error: null,
    };
    const res = await getMemberStatement('b1', 'u1', '2026-01-01', '2026-12-31');
    expect(res.data.map((r) => r.receivedAt)).toEqual(['R1', null, null, 'R4']);
    // Closed by an admin counts as paid, and the statement says who closed it.
    expect(res.data.map((r) => !!r.closedByAdmin)).toEqual([false, false, false, true]);
    // Only gigs with a payout are asked about.
    expect(rpcCalls.find((c) => c[0] === 'bw_payout_receipts')?.[1]).toEqual({ p_event_ids: ['e1', 'e2', 'e4'] });
  });

  it('no events: nothing is asked', async () => {
    expect(await getPayoutReceipts([])).toEqual({ data: [], error: null, supported: true });
    expect(rpcCalls).toHaveLength(0);
  });

  it('"Received" confirms the caller’s own payout of the gig', async () => {
    rpcResults.bw_confirm_payout_received = { data: [{ event_id: 'e1', user_id: 'me', received_at: 'R', by_member: true }], error: null };
    const res = await confirmPayoutReceived('e1');
    expect(rpcCalls[0]).toEqual(['bw_confirm_payout_received', { p_event_id: 'e1' }]);
    expect(res.data).toEqual({ event_id: 'e1', user_id: 'me', received_at: 'R', by_member: true, by_admin: false });
    rpcResults.bw_confirm_payout_received = { data: null, error: { code: 'P0002', message: 'There is no payout to confirm' } };
    expect((await confirmPayoutReceived('e1')).error).toBeTruthy();
  });

  it('an admin closes a payout sent 30 days ago and never confirmed', async () => {
    rpcResults.bw_close_unconfirmed_payout = { data: [{ event_id: 'e1', user_id: 'u2', received_at: 'R', by_member: false, by_admin: true }], error: null };
    const res = await closeUnconfirmedPayout('e1', 'u2');
    expect(rpcCalls[0]).toEqual(['bw_close_unconfirmed_payout', { p_event_id: 'e1', p_user_id: 'u2' }]);
    expect(res.data).toEqual({ event_id: 'e1', user_id: 'u2', received_at: 'R', by_member: false, by_admin: true });
    expect(res.error).toBeNull();
  });

  it('too early to close: the server says so with its own code', async () => {
    rpcResults.bw_close_unconfirmed_payout = { data: null, error: { code: 'BW222', message: 'A payout can be closed 30 days after it was sent' } };
    const res = await closeUnconfirmedPayout('e1', 'u2');
    expect(res.data).toBeNull();
    expect(isTooEarlyToClose(res.error)).toBe(true);
    expect(isTooEarlyToClose(new Error('boom'))).toBe(false);
    expect(isSharesLocked(res.error)).toBe(false);
  });
});

describe('paying (221)', () => {
  it('one musician goes through the function that checks the lock', async () => {
    rpcResults.bw_pay_member = { data: [{ user_id: 'u1', paid_at: 'T', paid_method: 'cashapp', paid_on: '2026-12-01', paid_note: null }], error: null };
    const res = await payMember('e1', 'u1', { method: 'cashapp', paidOn: '2026-12-01', note: null });
    expect(rpcCalls[0]).toEqual(['bw_pay_member', { p_event_id: 'e1', p_user_id: 'u1', p_method: 'cashapp', p_paid_on: '2026-12-01', p_note: null }]);
    expect(res.data?.paid_method).toBe('cashapp');
  });

  it('client not settled → refused with the lock’s own code, and no fallback', async () => {
    rpcResults.bw_pay_member = { data: null, error: { code: 'BW221', message: 'The client has not paid this gig in full yet' } };
    const one = await payMember('e1', 'u1', { method: 'cash', paidOn: null, note: null });
    expect(isSharesLocked(one.error)).toBe(true);
    rpcResults.bw_pay_event_members = { data: null, error: { code: 'BW221', message: 'The client has not paid this gig in full yet' } };
    const all = await payEventMembers('e1', { method: 'cash', paidOn: null, note: null });
    expect(isSharesLocked(all.error)).toBe(true);
    expect(rpcCalls.map((c) => c[0])).toEqual(['bw_pay_member', 'bw_pay_event_members']);
    expect(isSharesLocked(new Error('offline'))).toBe(false);
    expect(isSharesLocked(null)).toBe(false);
  });

  it('a database before 221 marks paid as before, without a method it would refuse', async () => {
    rpcResults.bw_pay_member = missing;
    rpcResults.bw_set_member_payout = { data: [{ user_id: 'u1', paid_at: 'T', paid_method: null, paid_on: '2026-12-01', paid_note: null }], error: null };
    await payMember('e1', 'u1', { method: 'bizum', paidOn: '2026-12-01', note: 'x' });
    expect(rpcCalls[1]).toEqual(['bw_set_member_payout', { p_event_id: 'e1', p_user_id: 'u1', p_paid: true, p_method: null, p_paid_on: '2026-12-01', p_note: 'x' }]);
    rpcCalls.length = 0;
    rpcResults.bw_pay_event_members = missing;
    rpcResults.bw_mark_event_payouts = { data: [], error: null };
    await payEventMembers('e1', { method: 'zelle', paidOn: '2026-12-01', note: null });
    expect(rpcCalls[1]).toEqual(['bw_mark_event_payouts', { p_event_id: 'e1', p_method: 'zelle', p_paid_on: '2026-12-01', p_note: null }]);
  });
});

describe('how a person wants to be paid (221)', () => {
  it('reads only the caller’s own row', async () => {
    tableResult.value = { data: { method: 'venmo', handle: 'marta-c' }, error: null };
    const res = await getMyPayoutPref('me');
    expect(tableCalls[0]).toEqual(['member_payout_prefs', 'method, handle', 'user_id', 'me']);
    expect(res).toEqual({ data: { method: 'venmo', handle: 'marta-c' }, error: null, supported: true });
  });

  it('none yet, an unknown method, and a database before 221', async () => {
    expect((await getMyPayoutPref('me')).data).toBeNull();
    tableResult.value = { data: { method: 'gold', handle: 'x' }, error: null };
    expect((await getMyPayoutPref('me')).data).toBeNull();
    tableResult.value = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.member_payout_prefs' in the schema cache" } };
    expect(await getMyPayoutPref('me')).toEqual({ data: null, error: null, supported: false });
  });

  it('saves and removes through the function', async () => {
    rpcResults.bw_set_my_payout_pref = { data: [{ method: 'zelle', handle: 'marta@example.com' }], error: null };
    const res = await setMyPayoutPref({ method: 'zelle', handle: 'marta@example.com' });
    expect(rpcCalls[0]).toEqual(['bw_set_my_payout_pref', { p_method: 'zelle', p_handle: 'marta@example.com' }]);
    expect(res.data).toEqual({ method: 'zelle', handle: 'marta@example.com' });
    rpcResults.bw_set_my_payout_pref = { data: [], error: null };
    expect((await setMyPayoutPref(null)).data).toBeNull();
    expect(rpcCalls[1]).toEqual(['bw_set_my_payout_pref', { p_method: null, p_handle: null }]);
  });

  it('the lineup’s preferences by user, for who manages the gig; nothing before 221', async () => {
    rpcResults.bw_event_payout_prefs = { data: [{ user_id: 'u1', method: 'venmo', handle: 'marta-c' }, { user_id: 'u2', method: 'cash', handle: null }, { user_id: 'u3', method: 'gold', handle: 'x' }], error: null };
    expect((await getEventPayoutPrefs('e1')).data).toEqual({ u1: { method: 'venmo', handle: 'marta-c' }, u2: { method: 'cash', handle: null } });
    rpcResults.bw_event_payout_prefs = missing;
    expect(await getEventPayoutPrefs('e1')).toEqual({ data: {}, error: null });
  });
});

// Review 12-21: what an undo of "Received" came to.
describe('undoOutcome', () => {
  it('reads each answer', async () => {
    const { undoOutcome } = await import('../payouts');
    const err = (code?: string, message = 'x') => Object.assign(new Error(message), { code });
    expect(undoOutcome(null)).toBe('done');
    expect(undoOutcome(err('BW224'))).toBe('refused');
    expect(undoOutcome(err('P0002'))).toBe('refused');
    expect(undoOutcome(err('P0002'), true)).toBe('done');
    expect(undoOutcome(err('PGRST202'))).toBe('refused');
    expect(undoOutcome(err('42883'))).toBe('refused');
    expect(undoOutcome(err('42501'))).toBe('refused');
    expect(undoOutcome(err(undefined, 'Failed to fetch'))).toBe('retry');
    expect(undoOutcome(err(undefined, 'Failed to fetch'), true)).toBe('retry');
  });
});
