import { describe, it, expect, vi } from 'vitest';
import { demoResidencyRpc, type DemoResidencyCtx } from '../demoResidency';
import type { Row } from '../seed';

const ctxFor = (role: 'admin' | 'member') => {
  const db: Record<string, Row[]> = {
    band_members: [
      { band_id: 'b', user_id: 'me', role, is_active: true },
      { band_id: 'b', user_id: 'marta', role: 'member', is_active: true },
      { band_id: 'b', user_id: 'leo', role: 'member', is_active: true },
    ],
  };
  let n = 0;
  const ctx: DemoResidencyCtx = {
    table: (name) => (db[name] ??= []),
    uuid: () => `id-${++n}`,
    persist: () => {},
    uid: 'me',
    isAdmin: (b) => db.band_members.some((m) => m.band_id === b && m.user_id === 'me' && m.role === 'admin'),
    isMember: (b) => db.band_members.some((m) => m.band_id === b && m.user_id === 'me'),
  };
  return { db, ctx };
};
// Edit all as the app sends it (263 rev 9: the defaults' key is required), unless the test names one.
const withKey = (name: string, args: Row, ctx: DemoResidencyCtx) => {
  const c = (args.p_changes || {}) as Row;
  let changes = c;
  if (!('defaults_key' in changes)) {
    const d = demoResidencyRpc('bw_gig_series_defaults', { p_series_id: args.p_series_id }, ctx).data as { key: string } | null;
    changes = { ...changes, defaults_key: d?.key };
  }
  // Round 10: a change confirms its count (plan_key required): counted first, as the sheet does.
  if (args.p_apply && !('plan_key' in changes)) {
    const dry = demoResidencyRpc(name, { ...args, p_changes: changes, p_apply: false }, ctx).data as { plan_key?: string } | null;
    changes = { ...changes, plan_key: dry?.plan_key };
  }
  return demoResidencyRpc(name, { ...args, p_changes: changes }, ctx);
};
const SERIES = { title: 'Blue Note', venue_name: 'Blue Note', weekdays: [5, 6], start_time: '21:00', end_time: '23:30', start_date: '2026-12-19', end_date: '2027-03-28', night_fee: 1200, currency: 'USD' };
const LINEUP = [{ user_id: 'me', role: 'Vocals', fee: 300 }, { user_id: 'marta', role: 'Keys', fee: 250 }, { user_id: 'leo', role: 'Drums', fee: 200 }];

describe('demo residencies (as 250)', () => {
  it('creates every night as a gig with the lineup; members cannot', () => {
    const { db, ctx } = ctxFor('admin');
    const r = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx);
    expect(r.error).toBeNull();
    expect((r.data as { nights: number }).nights).toBe(29);
    expect(db.events.filter((e) => e.series_id)).toHaveLength(29);
    expect(db.event_members).toHaveLength(87);
    const m = ctxFor('member');
    expect(demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, m.ctx).error?.message).toBe('residency_admins_only');
  });

  it('all upcoming nights keep the one edited on its own; a member answers once; end and extend', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    db.events.find((e) => e.id === ids[2])!.start_time = '22:00';
    const dry = withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { start_time: '20:30' }, p_apply: false, p_today: '2026-12-15' }, ctx).data as { changed: number; kept: number };
    expect(dry).toMatchObject({ changed: 28, kept: 1 });
    expect(db.events.filter((e) => e.start_time === '20:30')).toHaveLength(0);
    withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { start_time: '20:30' }, p_apply: true, p_today: '2026-12-15' }, ctx);
    expect(db.events.filter((e) => e.start_time === '20:30')).toHaveLength(28);

    const a = demoResidencyRpc('bw_answer_gig_series', { p_series_id: sid, p_cant: [ids[4]], p_today: '2026-12-15' }, ctx).data as { in: number; out: number };
    expect(a.out).toBe(1);
    expect(db.event_members.find((r) => r.event_id === ids[4] && r.user_id === 'me')!.status).toBe('declined');

    const plan = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { plan_key: string };
    const end = demoResidencyRpc('bw_end_gig_series', { p_series_id: sid, p_last_night: '2027-02-26', p_plan_key: plan.plan_key }, ctx).data as { cancelled: number };
    expect(end.cancelled).toBe(9);
    const ext = demoResidencyRpc('bw_extend_gig_series', { p_series_id: sid, p_count: 4 }, ctx).data as { nights: number; event_ids: string[] };
    expect(ext.nights).toBe(4);
    expect(db.events.filter((e) => ext.event_ids.includes(e.id)).every((e) => e.event_date > '2027-03-27')).toBe(true);
  });

  // Codex re-review 12-17 (#701 rev 2), as 263: end early keeps a night the
  // venue already paid, counts it in the preview and ends on it; an invite
  // whose nights were all cancelled is refused, not answered "0 of 0".
  it('end early keeps a paid night after the last one; an invite with no nights left is refused', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const paid = db.events.find((e) => e.id === ids[27])!;
    paid.payment_status = 'paid';
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { cancelled: number; kept_dates: string[]; plan_key: string };
    expect(pre).toMatchObject({ cancelled: 8, kept_dates: [paid.event_date] });
    // Round 3: a plan that changed meanwhile cancels nothing.
    expect(demoResidencyRpc('bw_end_gig_series', { p_series_id: sid, p_last_night: '2027-02-26', p_plan_key: 'stale' }, ctx).error?.message).toBe('residency_plan_changed');
    expect(db.events.filter((e) => e.status === 'cancelled')).toHaveLength(0);
    const end = demoResidencyRpc('bw_end_gig_series', { p_series_id: sid, p_last_night: '2027-02-26', p_plan_key: pre.plan_key }, ctx).data as { cancelled: number };
    expect(end.cancelled).toBe(8);
    expect(paid.status).toBe('confirmed');
    expect(db.gig_series.find((x) => x.id === sid)!.end_date).toBe(paid.event_date);
    const gone = demoResidencyRpc('bw_answer_gig_series_invite', { p_series_id: sid, p_event_ids: [ids[28]], p_cant: [], p_today: '2026-12-15' }, ctx);
    expect(gone.error?.message).toBe('residency_invite_gone');
  });

  // Codex round 6 (#701), as 263 rev 7: the editor's defaults key; nights on
  // one date and time named with their venue.
  it('a stale editor is refused; a kept night shares date and time: its venue names it', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const key = (demoResidencyRpc('bw_gig_series_defaults', { p_series_id: sid }, ctx).data as { key: string }).key;
    expect(typeof key).toBe('string');
    withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { night_fee: 1500 }, p_apply: true, p_today: '2026-12-15' }, ctx);
    const stale = withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { night_fee: 900, defaults_key: key }, p_apply: false, p_today: '2026-12-15' }, ctx);
    expect(stale.error?.message).toBe('residency_plan_changed');
    const [a, b] = [db.events.find((e) => e.id === ids[27])!, db.events.find((e) => e.id === ids[28])!];
    b.event_date = a.event_date;
    b.venue_name = 'Village Vanguard';
    b.payment_status = 'paid';
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { kept_dates: string[]; plan_key: string };
    expect(pre.kept_dates).toEqual([`${a.event_date} 21:00 · Village Vanguard`]);
    b.venue_name = 'Blue Note';
    a.venue_name = 'Village Vanguard';
    const again = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { plan_key: string };
    expect(again.plan_key).not.toBe(pre.plan_key);
  });

  // Codex round 12 (#701), as 263 rev 12.
  it('a night with no venue (named by its title) and one at that venue: the end time tells them apart', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const [a, b] = [db.events.find((e) => e.id === ids[27])!, db.events.find((e) => e.id === ids[28])!];
    Object.assign(a, { venue_name: null, title: 'Blue Note', start_time: '21:00', end_time: '22:00', payment_status: 'paid' });
    Object.assign(b, { event_date: a.event_date, venue_name: 'Blue Note', title: 'Blue Note', start_time: '21:00', end_time: '23:30' });
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { kept_dates: string[] };
    expect(pre.kept_dates).toEqual([`${a.event_date} 21:00–22:00 · Blue Note`]);
  });

  // Codex round 11 (#701), as 263 rev 11.
  it("end early's key keeps venue and title apart (a ':' can't move between them)", () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const a = db.events.find((e) => e.id === ids[28])!;
    Object.assign(a, { venue_name: 'Blue', title: 'Main:Late' });
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { plan_key: string };
    Object.assign(a, { venue_name: 'Blue:Main', title: 'Late' });
    const again = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { plan_key: string };
    expect(again.plan_key).not.toBe(pre.plan_key);
  });

  // Codex round 7 (#701), as 263 rev 8.
  it('same date, time and venue: the title names the kept night', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const [a, b] = [db.events.find((e) => e.id === ids[27])!, db.events.find((e) => e.id === ids[28])!];
    a.title = 'Main Stage';
    Object.assign(b, { event_date: a.event_date, title: 'Side Stage', payment_status: 'paid' });
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { kept_dates: string[] };
    expect(pre.kept_dates).toEqual([`${a.event_date} 21:00 · Blue Note · Side Stage`]);
  });

  it('same date, start, venue and title: the end time names the kept night', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const [a, b] = [db.events.find((e) => e.id === ids[27])!, db.events.find((e) => e.id === ids[28])!];
    Object.assign(b, { event_date: a.event_date, end_time: '22:00', payment_status: 'paid' });
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { kept_dates: string[]; plan_key: string };
    expect(pre.kept_dates).toEqual([`${a.event_date} 21:00–22:00 · Blue Note · Blue Note`]);
    b.end_time = '23:00';
    const again = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { plan_key: string };
    expect(again.plan_key).not.toBe(pre.plan_key);
  });

  it('no start time: the end time still names the kept night', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const [a, b] = [db.events.find((e) => e.id === ids[27])!, db.events.find((e) => e.id === ids[28])!];
    a.start_time = null;
    Object.assign(b, { event_date: a.event_date, start_time: null, end_time: '22:00', payment_status: 'paid' });
    const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2027-02-26' }, ctx).data as { kept_dates: string[] };
    expect(pre.kept_dates).toEqual([`${a.event_date} –22:00 · Blue Note · Blue Note`]);
  });

  it('an extension confirms the first night it showed', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string };
    const n = db.events.length;
    const stale = demoResidencyRpc('bw_extend_gig_series_from', { p_series_id: sid, p_first: '2027-03-26', p_until: null, p_count: 1 }, ctx);
    expect(stale.error?.message).toBe('residency_plan_changed');
    expect(db.events).toHaveLength(n);
    const ok = demoResidencyRpc('bw_extend_gig_series_from', { p_series_id: sid, p_first: '2027-04-02', p_until: null, p_count: 1 }, ctx).data as { last: string };
    expect(ok.last).toBe('2027-04-02');
  });

  it('edit all leaves played and paid nights as they are (as 263)', () => {
    const { db, ctx } = ctxFor('admin');
    const daily = { ...SERIES, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2027-01-04', end_date: '2027-01-06' };
    const { series_id: sid, event_ids: ids } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: daily, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    const [played, venuePaid, leoPaid] = ids.map((id) => db.events.find((e) => e.id === id)!);
    played.status = 'completed';
    venuePaid.payment_status = 'paid';
    db.event_members.find((m) => m.event_id === leoPaid.id && m.user_id === 'leo')!.paid_at = '2026-12-01T00:00:00Z';
    const changes = { night_fee: 850, lineup: LINEUP.filter((l) => l.user_id !== 'leo') };
    const pre = withKey('bw_update_gig_series', { p_series_id: sid, p_changes: changes, p_apply: false, p_today: '2026-12-15' }, ctx).data as { nights: number; changed: number; kept: number };
    // Each upcoming night changes in part (fee or lineup) and keeps the paid part.
    expect(pre).toMatchObject({ nights: 2, changed: 2, kept: 2 });
    withKey('bw_update_gig_series', { p_series_id: sid, p_changes: changes, p_apply: true, p_today: '2026-12-15' }, ctx);
    expect(played.fee).toBe(1200);
    expect(db.event_members.some((m) => m.event_id === played.id && m.user_id === 'leo')).toBe(true);
    expect(venuePaid.fee).toBe(1200);
    expect(db.event_members.some((m) => m.event_id === venuePaid.id && m.user_id === 'leo')).toBe(false);
    expect(leoPaid.fee).toBe(850);
    expect(db.event_members.some((m) => m.event_id === leoPaid.id && m.user_id === 'leo')).toBe(true);
  });

  it('a change without its count is refused (as 263 rev 10)', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string };
    const key = (demoResidencyRpc('bw_gig_series_defaults', { p_series_id: sid }, ctx).data as { key: string }).key;
    const r = demoResidencyRpc('bw_update_gig_series', { p_series_id: sid, p_changes: { night_fee: 850, defaults_key: key }, p_apply: true, p_today: '2026-12-15' }, ctx);
    expect(r.error?.message).toBe('residency_plan_changed');
    expect(db.gig_series.find((x) => x.id === sid)!.night_fee).toBe(1200);
  });

  it('edit all without the defaults key is refused (as 263 rev 9)', () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string };
    const blank = LINEUP.map((l) => (l.user_id === 'me' ? { ...l, fee: 350 } : { ...l, fee: null }));
    const r = demoResidencyRpc('bw_update_gig_series', { p_series_id: sid, p_changes: { lineup: blank }, p_apply: true, p_today: '2026-12-15' }, ctx);
    expect(r.error?.message).toBe('residency_plan_changed');
    expect(db.gig_series_members.find((m) => m.series_id === sid && m.user_id === 'marta')!.fee).toBe(250);
  });

    it("edit all's key covers the changes asked for", () => {
    const { db, ctx } = ctxFor('admin');
    const { series_id: sid } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, ctx).data as { series_id: string };
    const leoAt = (fee: number) => LINEUP.map((l) => (l.user_id === 'leo' ? { ...l, fee } : l));
    const k = (withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { lineup: leoAt(225) }, p_apply: false, p_today: '2026-12-15' }, ctx).data as { plan_key: string }).plan_key;
    const r = withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { lineup: leoAt(2), plan_key: k }, p_apply: true, p_today: '2026-12-15' }, ctx);
    expect(r.error?.message).toBe('residency_plan_changed');
    expect(db.gig_series_members.find((m) => m.series_id === sid && m.user_id === 'leo')!.fee).toBe(200);
  });

  it("edit all's key covers what changes on each night: a payout undone since the count refuses it", () => {
    const { db, ctx } = ctxFor('admin');
    const daily = { ...SERIES, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2027-01-04', end_date: '2027-01-05' };
    const { series_id: sid, event_ids: [a] } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: daily, p_lineup: LINEUP }, ctx).data as { series_id: string; event_ids: string[] };
    db.events.find((e) => e.id === a)!.fee = 1234;
    const leo = db.event_members.find((m) => m.event_id === a && m.user_id === 'leo')!;
    leo.paid_at = '2026-12-01T00:00:00Z';
    const changes = { night_fee: 900, lineup: LINEUP.filter((l) => l.user_id !== 'leo').map((l) => (l.user_id === 'marta' ? { ...l, fee: 300 } : l)) };
    const pv = withKey('bw_update_gig_series', { p_series_id: sid, p_changes: changes, p_apply: false, p_today: '2026-12-15' }, ctx).data as { plan_key: string };
    leo.paid_at = null;
    const r = withKey('bw_update_gig_series', { p_series_id: sid, p_changes: { ...changes, plan_key: pv.plan_key }, p_apply: true, p_today: '2026-12-15' }, ctx);
    expect(r.error?.message).toBe('residency_plan_changed');
    expect(db.event_members.some((m) => m.event_id === a && m.user_id === 'leo')).toBe(true);
  });

  it('fees: a member sees only their own, no night fee', () => {
    const admin = ctxFor('admin');
    const { series_id: sid } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: SERIES, p_lineup: LINEUP }, admin.ctx).data as { series_id: string };
    admin.db.band_members[0].role = 'member';
    const f = demoResidencyRpc('bw_gig_series_fees', { p_series_ids: [sid] }, admin.ctx).data as { night_fee: number | null; fees: unknown[] }[];
    expect(f[0].night_fee).toBeNull();
    expect(f[0].fees).toEqual([{ user_id: 'me', fee: 300 }]);
  });

  // Codex round 5 (#701): the demo counts from the band's today too (the
  // picker does): at 8 PM in New York it's already tomorrow in UTC.
  it("end early and extend count from the band's today", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T01:00:00Z')); // Dec 17, 8 PM in New York
    try {
      const { db, ctx } = ctxFor('admin');
      db.bands = [{ id: 'b', time_zone: 'America/New_York' }];
      const daily = { ...SERIES, weekdays: [0, 1, 2, 3, 4, 5, 6], start_date: '2026-12-17', end_date: '2026-12-18' };
      const { series_id: sid } = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: daily, p_lineup: LINEUP }, ctx).data as { series_id: string };
      const pre = demoResidencyRpc('bw_end_gig_series_preview', { p_series_id: sid, p_last_night: '2026-12-17' }, ctx).data as { cancelled: number };
      expect(pre.cancelled).toBe(1);
      const old = demoResidencyRpc('bw_create_gig_series', { p_band_id: 'b', p_series: { ...daily, start_date: '2026-12-10', end_date: '2026-12-11' }, p_lineup: LINEUP }, ctx).data as { series_id: string };
      const x = demoResidencyRpc('bw_extend_gig_series', { p_series_id: old.series_id, p_until: null, p_count: 1 }, ctx).data as { last: string };
      expect(x.last).toBe('2026-12-17');
    } finally {
      vi.useRealTimers();
    }
  });
});
