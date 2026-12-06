/**
 * M1 (migration 221) in the demo: its client answers the new functions like
 * the database. The shares of a gig the client has not paid in full are
 * locked; a payout is "sent" until the member confirms; a person's payout
 * preference is theirs, read by the admins of their gigs only.
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { createDemoClient } from '../demoClient';
import { buildSeed, DEMO_USER } from '../seed';
import { PAYOUT_METHODS } from '@/lib/payouts';

describe('demo seed: how the musicians want to be paid', () => {
  const seed = buildSeed();
  it('some musicians have a preference, with a handle unless it is cash or a check', () => {
    expect(seed.member_payout_prefs.length).toBeGreaterThanOrEqual(3);
    for (const p of seed.member_payout_prefs) {
      expect(PAYOUT_METHODS).toContain(p.method);
      if (p.method === 'cash' || p.method === 'check') expect(p.handle ?? null).toBeNull();
      else expect(p.handle).toBeTruthy();
    }
  });
});

describe('demo client: payouts paid and confirmed (221)', () => {
  let c: any;
  let weddingId: string; // the client paid the deposit only: locked
  let festId: string; // the client paid in full: open
  let me: string;
  let sam: string;
  const asMember = async () => {
    const row = (await c.from('band_members').select('id').eq('user_id', me).single()).data;
    await c.from('band_members').update({ role: 'member' }).eq('id', row.id);
  };
  const asAdmin = async () => {
    const row = (await c.from('band_members').select('id').eq('user_id', me).single()).data;
    await c.from('band_members').update({ role: 'admin' }).eq('id', row.id);
  };
  const payouts = async (eventId: string) => (await c.rpc('bw_event_member_payouts', { p_event_ids: [eventId] })).data as any[];
  const receipts = async (eventId: string) => (await c.rpc('bw_payout_receipts', { p_event_ids: [eventId] })).data as any[];

  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    weddingId = (await c.from('events').select('id').eq('title', 'Hudson Valley Wedding').single()).data.id;
    festId = (await c.from('events').select('id').eq('title', 'Summer Fest Opening').single()).data.id;
    me = DEMO_USER.id;
    sam = (await c.from('profiles').select('id').eq('full_name', 'Sam O.').single()).data.id;
  });

  it('payouts marked before 221 are closed: each has a receipt that is not the member’s', async () => {
    const paid = (await payouts(weddingId)).filter((r) => r.paid_at);
    const got = await receipts(weddingId);
    expect(got).toHaveLength(paid.length);
    expect(got.every((r) => r.by_member === false && r.received_at)).toBe(true);
  });

  it('client not settled: nobody new can be paid, one by one or all at once', async () => {
    const one = await c.rpc('bw_pay_member', { p_event_id: weddingId, p_user_id: sam, p_method: 'zelle', p_paid_on: null, p_note: null });
    expect(one.error?.code).toBe('BW221');
    const all = await c.rpc('bw_pay_event_members', { p_event_id: weddingId, p_method: 'zelle', p_paid_on: null, p_note: null });
    expect(all.error?.code).toBe('BW221');
    expect((await payouts(weddingId)).find((r) => r.user_id === sam).paid_at).toBeNull();
  });

  it('a payout already sent on a locked gig can still be corrected', async () => {
    const paid = (await payouts(weddingId)).find((r) => r.paid_at && r.user_id !== me);
    const res = await c.rpc('bw_pay_member', { p_event_id: weddingId, p_user_id: paid.user_id, p_method: 'check', p_paid_on: null, p_note: 'Check #7' });
    expect(res.error).toBeNull();
    expect(res.data[0]).toMatchObject({ paid_method: 'check', paid_note: 'Check #7', paid_at: paid.paid_at });
  });

  it('client settled: paid is "sent" until the member confirms', async () => {
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: sam, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    const res = await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'cashapp', p_paid_on: null, p_note: null });
    expect(res.error).toBeNull();
    expect(res.data[0]).toMatchObject({ user_id: sam, paid_method: 'cashapp' });
    expect((await receipts(festId)).find((r) => r.user_id === sam)).toBeUndefined();
    // Nobody confirms for someone else.
    const notMine = await c.rpc('bw_confirm_payout_received', { p_event_id: weddingId });
    expect(notMine.error).toBeTruthy();
  });

  it('the member confirms their own payout; confirming twice changes nothing', async () => {
    // Another admin pays the demo user, who is then a member.
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'venmo', p_paid_on: null, p_note: null });
    await c.from('event_members').update({ paid_at: new Date().toISOString(), paid_method: 'venmo', received_at: null }).eq('event_id', festId).eq('user_id', me);
    await asMember();
    expect((await receipts(festId)).filter((r) => r.user_id === me)).toHaveLength(0);
    const first = await c.rpc('bw_confirm_payout_received', { p_event_id: festId });
    expect(first.error).toBeNull();
    expect(first.data[0]).toMatchObject({ event_id: festId, user_id: me, by_member: true });
    const again = await c.rpc('bw_confirm_payout_received', { p_event_id: festId });
    expect(again.data[0].received_at).toBe(first.data[0].received_at);
    // A member sees only their own receipt.
    const mine = await receipts(festId);
    expect(mine.map((r) => r.user_id)).toEqual([me]);
    await asAdmin();
  });

  it('an admin closes a payout nobody confirmed, 30 days after it was sent and not before', async () => {
    const close = () => c.rpc('bw_close_unconfirmed_payout', { p_event_id: festId, p_user_id: sam });
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: sam, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'venmo', p_paid_on: null, p_note: null });
    const early = await close();
    expect(early.error?.code).toBe('BW222');
    expect((await receipts(festId)).filter((r) => r.user_id === sam)).toHaveLength(0);
    // Sent 31 days ago.
    await c.from('event_members').update({ paid_at: new Date(Date.now() - 31 * 86_400_000).toISOString() }).eq('event_id', festId).eq('user_id', sam);
    await asMember();
    expect((await close()).error).toBeTruthy();
    await asAdmin();
    const done = await close();
    expect(done.error).toBeNull();
    expect(done.data[0]).toMatchObject({ event_id: festId, user_id: sam, by_member: false, by_admin: true });
    expect((await close()).data[0].received_at).toBe(done.data[0].received_at);
    expect((await receipts(festId)).find((r) => r.user_id === sam)).toMatchObject({ by_member: false, by_admin: true });
    // Unmarked and sent again: open, and nobody closed the new one.
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: sam, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'venmo', p_paid_on: null, p_note: null });
    expect((await receipts(festId)).filter((r) => r.user_id === sam)).toHaveLength(0);
    expect((await close()).error?.code).toBe('BW222');
  });

  it('an admin paying their own share closes it at once', async () => {
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: me, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: me, p_method: 'cash', p_paid_on: null, p_note: null });
    const mine = (await receipts(festId)).find((r) => r.user_id === me);
    expect(mine).toMatchObject({ by_member: true });
  });

  it('pay all on a settled gig leaves every payout waiting, except the payer’s own', async () => {
    // The demo database outlives a test: start from nobody paid.
    for (const r of await payouts(festId)) await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: r.user_id, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    const { data, error } = await c.rpc('bw_pay_event_members', { p_event_id: festId, p_method: 'zelle', p_paid_on: null, p_note: null });
    expect(error).toBeNull();
    expect(data).toHaveLength(5);
    expect((await receipts(festId)).map((r) => r.user_id)).toEqual([me]);
  });

  it('unmarking a payout takes the receipt with it', async () => {
    for (const r of await payouts(festId)) await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: r.user_id, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: me, p_method: 'cash', p_paid_on: null, p_note: null });
    expect(await receipts(festId)).toHaveLength(1);
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: me, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    expect(await receipts(festId)).toEqual([]);
    // Paid again through an older app's function: sent, not confirmed.
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: sam, p_paid: true, p_method: 'cash', p_paid_on: null, p_note: null });
    expect(await receipts(festId)).toEqual([]);
  });

  it('the new functions take the new methods and refuse unknown ones; only admins pay', async () => {
    for (const m of ['cashapp', 'revolut', 'wise', 'upi', 'bizum', 'satispay', 'interac', 'payid', 'other']) {
      expect((await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: m, p_paid_on: null, p_note: null })).error).toBeNull();
    }
    expect((await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'gold', p_paid_on: null, p_note: null })).error).toBeTruthy();
    await asMember();
    expect((await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'cash', p_paid_on: null, p_note: null })).error?.code).toBe('42501');
    expect((await c.rpc('bw_pay_event_members', { p_event_id: festId, p_method: 'cash', p_paid_on: null, p_note: null })).error?.code).toBe('42501');
    await asAdmin();
  });

  it('a preference is set once, read back by its owner, and removed', async () => {
    expect((await c.from('member_payout_prefs').select('method, handle').eq('user_id', me).maybeSingle()).data).toBeNull();
    const set = await c.rpc('bw_set_my_payout_pref', { p_method: 'venmo', p_handle: 'leo-m' });
    expect(set.data[0]).toEqual({ method: 'venmo', handle: 'leo-m' });
    expect((await c.from('member_payout_prefs').select('method, handle').eq('user_id', me).maybeSingle()).data).toEqual({ method: 'venmo', handle: 'leo-m' });
    await c.rpc('bw_set_my_payout_pref', { p_method: 'cash', p_handle: null });
    expect((await c.from('member_payout_prefs').select('method, handle').eq('user_id', me).maybeSingle()).data).toEqual({ method: 'cash', handle: null });
    expect((await c.rpc('bw_set_my_payout_pref', { p_method: 'zelle', p_handle: null })).error).toBeTruthy();
    await c.rpc('bw_set_my_payout_pref', { p_method: null, p_handle: null });
    expect((await c.from('member_payout_prefs').select('method, handle').eq('user_id', me).maybeSingle()).data).toBeNull();
  });

  it('nobody reads someone else’s preference from the table; an admin gets the lineup’s through the function', async () => {
    const all = (await c.from('member_payout_prefs').select('user_id, method, handle')).data as any[];
    expect(all.every((r) => r.user_id === me)).toBe(true);
    const lineup = (await c.rpc('bw_event_payout_prefs', { p_event_id: festId })).data as any[];
    expect(lineup.length).toBeGreaterThanOrEqual(3);
    expect(lineup.every((r) => r.user_id && PAYOUT_METHODS.includes(r.method))).toBe(true);
    await asMember();
    expect((await c.rpc('bw_event_payout_prefs', { p_event_id: festId })).data).toEqual([]);
    await asAdmin();
  });
});

// 223 (owner 12-06: «Solo confermati»): the demo's member stats follow the
// database: "paid" is only closed payouts, "sent" is money not confirmed yet.
describe('demo client: member stats count only confirmed payouts (223)', () => {
  let c: any;
  let festId: string;
  let bandId: string;
  let sam: string;
  const today = new Date().toISOString().slice(0, 10);
  const statsOf = async (userId: string) =>
    ((await c.rpc('bw_member_stats', { p_band_id: bandId, p_from: '2000-01-01', p_to: '2100-01-01', p_today: today })).data as any[]).find((r) => r.user_id === userId);

  beforeEach(async () => {
    localStorage.clear();
    c = createDemoClient();
    const fest = (await c.from('events').select('id, band_id').eq('title', 'Summer Fest Opening').single()).data;
    festId = fest.id;
    bandId = fest.band_id;
    sam = (await c.from('profiles').select('id').eq('full_name', 'Sam O.').single()).data.id;
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: sam, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
  });

  it('a payout the admin marked is "sent", not "paid", until it is closed', async () => {
    const before = await statsOf(sam);
    expect(before.sent).toBe(0);
    const fee = Number((await c.rpc('bw_event_member_payouts', { p_event_ids: [festId] })).data.find((r: any) => r.user_id === sam).fee);
    expect(fee).toBeGreaterThan(0);
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: sam, p_method: 'venmo', p_paid_on: null, p_note: null });
    const after = await statsOf(sam);
    expect(after.sent).toBe(fee);
    expect(after.paid).toBe(before.paid);
    expect(after.earned).toBe(before.earned);
  });

  it('an admin paying their own share closes it at once: it is paid', async () => {
    const me = DEMO_USER.id;
    await c.rpc('bw_set_member_payout', { p_event_id: festId, p_user_id: me, p_paid: false, p_method: null, p_paid_on: null, p_note: null });
    const before = await statsOf(me);
    const fee = Number((await c.rpc('bw_event_member_payouts', { p_event_ids: [festId] })).data.find((r: any) => r.user_id === me).fee);
    await c.rpc('bw_pay_member', { p_event_id: festId, p_user_id: me, p_method: 'zelle', p_paid_on: null, p_note: null });
    const after = await statsOf(me);
    expect(after.paid).toBe(before.paid + fee);
    expect(after.sent).toBe(before.sent);
  });
});
