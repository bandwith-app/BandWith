/**
 * Gig residencies in the demo (migration 250): the RPCs, on the demo tables,
 * with the database's rules (admins only, 104 nights, nights edited on their
 * own kept, a member's single answer). Notifications are left out.
 */
import { bandToday, residencyDates } from '@/lib/residency';
import type { Row } from './seed';

export interface DemoResidencyCtx {
  table: (name: string) => Row[];
  uuid: () => string;
  persist: () => void;
  uid: string;
  isAdmin: (bandId: string) => boolean;
  isMember: (bandId: string) => boolean;
}

type Out = { handled: boolean; data?: unknown; error?: { message: string; code: string } | null };
const refuse = (message: string, code = '22023'): Out => ({ handled: true, data: null, error: { message, code } });
const live = (e: Row) => !['cancelled', 'canceled'].includes(String(e.status || '').toLowerCase());

function addNights(ctx: DemoResidencyCtx, s: Row, dates: string[]): string[] {
  const now = new Date().toISOString();
  const ids: string[] = [];
  for (const d of dates) {
    const id = ctx.uuid();
    ids.push(id);
    ctx.table('events').push({
      id, band_id: s.band_id, title: s.title, event_type: 'gig', status: 'confirmed', event_date: d, date: d,
      start_time: s.start_time, end_time: s.end_time, venue: s.venue_name, venue_name: s.venue_name,
      venue_address: s.venue_address, venue_city: s.venue_city, fee: s.night_fee ?? 0, price: 0,
      currency: s.currency || 'USD', notes: s.notes ?? null, ...((s.for_band as Row | null) ?? {}), series_id: s.id, created_by: ctx.uid,
      created_at: now, updated_at: now, payment_status: 'pending',
    });
    for (const m of ctx.table('gig_series_members').filter((r) => r.series_id === s.id)) {
      const me = m.user_id === ctx.uid;
      ctx.table('event_members').push({
        id: ctx.uuid(), created_at: now, event_id: id, user_id: m.user_id, role: m.role ?? null, fee: m.fee ?? 0,
        status: me ? 'confirmed' : 'pending', responded_at: me ? now : null,
      });
    }
  }
  return ids;
}

/** End early's plan, as 263's bw_series_end_plan: a night played or paid after the cut stays on. */
/** The band's today, as 263's bw_series_band_today (round 5: not UTC). */
const bandDay = (ctx: DemoResidencyCtx, s: Row) => bandToday((ctx.table('bands').find((b) => b.id === s.band_id)?.time_zone as string | undefined) ?? null);

function endPlan(ctx: DemoResidencyCtx, s: Row, last: string): { cancel: Row[]; kept: string[]; key: string } {
  const today = bandDay(ctx, s);
  const cut = last > today ? last : today;
  const settled = (e: Row) =>
    String(e.status || '').toLowerCase() === 'completed' ||
    String(e.payment_status || '').toLowerCase() === 'paid' ||
    ctx.table('event_members').some((m) => m.event_id === e.id && m.paid_at);
  const after = ctx.table('events').filter((e) => e.series_id === s.id && e.band_id === s.band_id && e.event_date > cut && live(e));
  return {
    cancel: after.filter((e) => !settled(e)),
    // Round 5, 6: with its time when another night shares the date, and its venue when one shares the time too.
    kept: after
      .filter(settled)
      .map((e) => {
        const same = after.filter((o) => o.id !== e.id && o.event_date === e.event_date);
        const sameTime = same.filter((o) => (o.start_time ?? null) === (e.start_time ?? null));
        // Round 9: same venue and title too: its end time.
        // Round 12: named the same (a night with no venue goes by its title).
        const named = (x: Row) => String(x.venue_name || '').trim() || (x.title ?? null);
        const twin = sameTime.some((o) => named(o) === named(e)
          && ((o.title ?? null) === (e.title ?? null) || String(o.venue_name || '').trim() !== String(e.venue_name || '').trim()));
        // Round 10: a night with no start keeps its end time.
        const time = same.length ? `${e.start_time ? String(e.start_time).slice(0, 5) : ''}${twin && e.end_time ? `–${String(e.end_time).slice(0, 5)}` : ''}` || null : null;
        const venue = sameTime.length ? String(e.venue_name || e.title || '') || null : null;
        // Round 7: same venue too: its title.
        const title = e.venue_name && sameTime.some((o) => String(o.venue_name || '').trim() === String(e.venue_name).trim()) ? String(e.title || '') || null : null;
        return [String(e.event_date), [time, venue, title].filter(Boolean).join(' · ')].filter(Boolean).join(' ');
      })
      .sort(),
    // 263 (round 4, 5, 6): each night after the cut, its date, time, venue, title and decision.
    // Round 11: as JSON, field by field (a ':' in a venue or title can't move between them).
    key: JSON.stringify([cut, [...after].sort((x, y) => (String(x.id) < String(y.id) ? -1 : 1)).map((e) => [e.id, e.event_date, e.start_time ?? null, e.end_time ?? null, e.venue_name ?? null, e.title ?? null, !settled(e)])]),
  };
}

/** A lineup row with a payout (263 bw_series_member_settled): paid, with a receipt, or flagged. */
const memberSettled = (ctx: DemoResidencyCtx, eventId: unknown, userId: unknown) =>
  ctx.table('event_members').some((m) => m.event_id === eventId && m.user_id === userId && m.paid_at) ||
  ctx.table('payout_receipts').some((r) => r.event_id === eventId && r.user_id === userId) ||
  ctx.table('payout_notes').some((n) => n.event_id === eventId && n.user_id === userId && n.flagged_at);

/** Where an extension starts (263 bw_series_extend_start): after every night, never before the band's today. */
function extendStart(ctx: DemoResidencyCtx, s: Row): string {
  const lastNight = ctx.table('events').filter((e) => e.series_id === s.id).map((e) => e.event_date as string).sort().pop() || s.start_date;
  const after = [s.end_date, lastNight, s.start_date].filter(Boolean).sort().pop() as string;
  const next = new Date(`${after}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const today = bandDay(ctx, s);
  return next.toISOString().slice(0, 10) > today ? next.toISOString().slice(0, 10) : today;
}

/** A series' defaults as one text (263 bw_series_defaults_text): times, venue fee, lineup. */
const defaultsOf = (ctx: DemoResidencyCtx, s: Row) =>
  JSON.stringify([s.start_time, s.end_time, s.night_fee, ctx.table('gig_series_members').filter((m) => m.series_id === s.id).map((m) => [m.user_id, m.role ?? null, m.fee ?? null]).sort()]);

export function demoResidencyRpc(name: string, args: Row, ctx: DemoResidencyCtx): Out {
  const series = (id: unknown) => ctx.table('gig_series').find((s) => s.id === id);
  switch (name) {
    case 'bw_create_gig_series': {
      const band = String(args.p_band_id || '');
      if (!ctx.isAdmin(band)) return refuse('residency_admins_only', '42501');
      const p = (args.p_series || {}) as Row;
      const weekdays = [...new Set(((p.weekdays || []) as unknown[]).map(Number))];
      const { dates, error } = residencyDates({ weekdays, startDate: p.start_date, endDate: p.end_date ?? null, count: p.count ?? null });
      if (error) return refuse(`residency_${error}`);
      const lineup = (Array.isArray(args.p_lineup) ? args.p_lineup : []) as Row[];
      if (lineup.some((l) => !ctx.table('band_members').some((m) => m.band_id === band && m.user_id === l.user_id && m.is_active !== false))) {
        return refuse('residency_lineup_not_member', '42501');
      }
      const now = new Date().toISOString();
      const s: Row = {
        id: ctx.uuid(), band_id: band, title: String(p.title || p.venue_name || 'Residency'), venue_name: p.venue_name ?? null,
        venue_address: p.venue_address ?? null, venue_city: p.venue_city ?? null, weekdays, start_time: p.start_time ?? null,
        end_time: p.end_time ?? null, start_date: dates[0], end_date: dates[dates.length - 1], night_fee: p.night_fee ?? null,
        currency: p.currency ?? 'USD', notes: p.notes ?? null, for_band: p.for_band ?? null, status: 'active', created_by: ctx.uid, created_at: now, updated_at: now,
      };
      ctx.table('gig_series').push(s);
      lineup.forEach((l, i) => ctx.table('gig_series_members').push({ series_id: s.id, user_id: l.user_id, role: l.role ?? null, fee: l.fee ?? null, created_at: new Date(Date.now() + i).toISOString() }));
      const ids = addNights(ctx, s, dates);
      ctx.persist();
      return { handled: true, data: { series_id: s.id, event_ids: ids, nights: ids.length, first: dates[0], last: dates[dates.length - 1] }, error: null };
    }
    case 'bw_gig_series_fees': {
      const ids = (Array.isArray(args.p_series_ids) ? args.p_series_ids : []) as string[];
      const data = ctx.table('gig_series')
        .filter((s) => ids.includes(s.id) && ctx.isMember(s.band_id))
        .map((s) => {
          const admin = ctx.isAdmin(s.band_id);
          return {
            series_id: s.id,
            night_fee: admin ? s.night_fee ?? null : null,
            fees: ctx.table('gig_series_members').filter((m) => m.series_id === s.id && (admin || m.user_id === ctx.uid)).map((m) => ({ user_id: m.user_id, fee: m.fee ?? null })),
          };
        });
      return { handled: true, data, error: null };
    }
    case 'bw_gig_series_defaults': {
      const s = series(args.p_series_id);
      if (!s || !ctx.isAdmin(s.band_id)) return refuse('residency_admins_only', '42501');
      const members = ctx.table('gig_series_members').filter((m) => m.series_id === s.id).sort((a, b) => (a.user_id < b.user_id ? -1 : 1));
      return {
        handled: true,
        data: { key: defaultsOf(ctx, s), start_time: s.start_time ?? null, end_time: s.end_time ?? null, night_fee: s.night_fee ?? null, members: members.map((m) => ({ user_id: m.user_id, role: m.role ?? null, fee: m.fee ?? null })) },
        error: null,
      };
    }
    case 'bw_update_gig_series': {
      const s = series(args.p_series_id);
      if (!s || !ctx.isAdmin(s.band_id)) return refuse('residency_admins_only', '42501');
      const c = (args.p_changes || {}) as Row;
      // 263 (round 6): the defaults the editor was opened with, or nothing.
      // Round 9: required, as 263 rev 9 (a form without the admin's snapshot would blank others' fees).
      if (typeof c.defaults_key !== 'string' || c.defaults_key !== defaultsOf(ctx, s)) return refuse('residency_plan_changed', '40001');
      const today = String(args.p_today || bandDay(ctx, s));
      // 263 (round 4): the plan the count showed, or nothing.
      // Round 10: required, as 263 rev 10 (a change without its count's key is refused).
      if (args.p_apply) {
        const { plan_key: confirmed, ...rest } = c;
        if (typeof confirmed !== 'string') return refuse('residency_plan_changed', '40001');
        const now = demoResidencyRpc(name, { ...args, p_changes: rest, p_apply: false }, ctx);
        if ((now.data as Row | null)?.plan_key !== confirmed) return refuse('residency_plan_changed', '40001');
      }
      const apply = !!args.p_apply;
      const start = 'start_time' in c ? c.start_time || null : s.start_time;
      const end = 'end_time' in c ? c.end_time || null : s.end_time;
      const members = ctx.table('gig_series_members').filter((m) => m.series_id === s.id);
      const oldIds = members.map((m) => m.user_id).sort();
      // Round 5: amounts to the cent, as they are saved.
      const cents = (v: unknown) => (v == null || v === '' ? v : Math.round(Number(v) * 100) / 100);
      if ('night_fee' in c) c.night_fee = cents(c.night_fee);
      const lineup = (Array.isArray(c.lineup) ? (c.lineup as Row[]).map((l) => ({ ...l, fee: cents(l.fee) })) : null) as Row[] | null;
      // Round 5: the series' defaults are part of the plan (no stale overwrite).
      const defaults = defaultsOf(ctx, s);
      const newIds = lineup ? lineup.map((l) => l.user_id).sort() : oldIds;
      const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
      let nights = 0, changed = 0;
      const kept: string[] = [];
      const changedIds: string[] = [];
      // Round 9, as 263: the changes asked for, as saved, in the key.
      const asked = JSON.stringify([
        'start_time' in c || 'end_time' in c ? [start, end] : null,
        'night_fee' in c ? Number(c.night_fee || 0) : null,
        lineup ? lineup.map((l) => [l.user_id, l.role ?? null, l.fee ?? null]).sort() : null,
      ]);
      // Round 8, as 263: what changes on each night, in the key.
      const bits: string[] = [];
      // Round 7, as 263 (H1): a night played is never one of the upcoming ones.
      for (const e of ctx.table('events').filter((x) => x.series_id === s.id && x.event_date >= today && live(x) && String(x.status || '').toLowerCase() !== 'completed').sort((a, b) => (a.event_date < b.event_date ? -1 : 1))) {
        nights++;
        let follows = false, own = false;
        if ('start_time' in c || 'end_time' in c) {
          if ((e.start_time ?? null) === (s.start_time ?? null) && (e.end_time ?? null) === (s.end_time ?? null)) {
            if (e.start_time !== start || e.end_time !== end) { follows = true; bits.push(`T:${e.id}`); if (apply) { e.start_time = start; e.end_time = end; } }
          } else own = true;
        }
        if ('night_fee' in c) {
          if (Number(e.fee || 0) === Number(s.night_fee || 0)) {
            if (Number(e.fee || 0) !== Number(c.night_fee || 0)) {
              // As 263 (H1): a night the venue paid keeps the fee it was paid.
              if (String(e.payment_status || '').toLowerCase() === 'paid') own = true;
              else { follows = true; bits.push(`F:${e.id}`); if (apply) e.fee = Number(c.night_fee || 0); }
            }
          } else own = true;
        }
        if (lineup) {
          const rows = ctx.table('event_members').filter((r) => r.event_id === e.id);
          if (!sameSet(newIds, oldIds)) {
            if (sameSet(rows.map((r) => r.user_id).sort(), oldIds) && oldIds.some((u) => !newIds.includes(u) && memberSettled(ctx, e.id, u))) {
              // As 263 (H1): someone leaving already has a payout for this night: the night keeps its lineup.
              own = true;
            } else if (sameSet(rows.map((r) => r.user_id).sort(), oldIds)) {
              follows = true;
              bits.push(`L:${e.id}`);
              if (apply) {
                const all = ctx.table('event_members');
                for (let i = all.length - 1; i >= 0; i--) if (all[i].event_id === e.id && !newIds.includes(all[i].user_id)) all.splice(i, 1);
                for (const l of lineup.filter((x) => !oldIds.includes(x.user_id))) all.push({ id: ctx.uuid(), event_id: e.id, user_id: l.user_id, role: l.role ?? null, fee: l.fee ?? 0, status: 'pending', created_at: new Date().toISOString() });
              }
            } else own = true;
          }
          for (const l of lineup) {
            const m = members.find((x) => x.user_id === l.user_id);
            if (!m || (Number(l.fee ?? 0) === Number(m.fee ?? 0) && (l.role ?? null) === (m.role ?? null))) continue;
            const r = rows.find((x) => x.user_id === l.user_id);
            if (!r) continue;
            // As 263 (H1): a row with a payout is never edited.
            if (Number(r.fee ?? 0) === Number(m.fee ?? 0) && (r.role ?? null) === (m.role ?? null) && !memberSettled(ctx, e.id, l.user_id)) { follows = true; bits.push(`M:${e.id}:${l.user_id}`); if (apply) { r.fee = Number(l.fee ?? 0); r.role = l.role ?? null; } }
            else own = true;
          }
        }
        if (follows) { changed++; changedIds.push(String(e.id)); }
        if (own) kept.push(e.id);
      }
      if (apply) {
        s.start_time = start;
        s.end_time = end;
        if ('night_fee' in c) s.night_fee = Number(c.night_fee || 0);
        if (lineup) {
          const all = ctx.table('gig_series_members');
          for (let i = all.length - 1; i >= 0; i--) if (all[i].series_id === s.id) all.splice(i, 1);
          lineup.forEach((l) => all.push({ series_id: s.id, user_id: l.user_id, role: l.role ?? null, fee: l.fee ?? null, created_at: new Date().toISOString() }));
        }
        ctx.persist();
      }
      return { handled: true, data: { nights, changed, kept: kept.length, kept_event_ids: kept, plan_key: `${today}|${changedIds.join()}|${kept.join()}|${defaults}|${bits.join()}|${asked}` }, error: null };
    }
    case 'bw_answer_gig_series':
    case 'bw_answer_gig_series_invite':
    case 'bw_answer_gig_series_seen': {
      const s = series(args.p_series_id);
      if (!s || !ctx.isMember(s.band_id)) return refuse('residency_not_member', '42501');
      // 263 (round 5): the band's today, whatever the phone's.
      const today = bandDay(ctx, s);
      const cant = (Array.isArray(args.p_cant) ? args.p_cant : []) as string[];
      // 263: an invite's answer changes only that invite's nights (289: NULL is the whole series).
      const scope =
        name === 'bw_answer_gig_series_invite' || (name === 'bw_answer_gig_series_seen' && args.p_event_ids != null)
          ? ((Array.isArray(args.p_event_ids) ? args.p_event_ids : []) as string[])
          : null;
      if (scope && scope.length === 0) return refuse('residency_invite');
      // 289 (Dec 20 feedback #103): a night on another day than the one shown: nothing is written.
      if (name === 'bw_answer_gig_series_seen') {
        const seen = (args.p_seen && typeof args.p_seen === 'object' ? args.p_seen : {}) as Record<string, string>;
        const moved = ctx
          .table('events')
          .filter((e) => e.series_id === s.id && e.band_id === s.band_id && e.id in seen && String(e.event_date).slice(0, 10) !== seen[e.id])
          .sort((a, b) => String(a.event_date).localeCompare(String(b.event_date)))
          .map((e) => ({ id: e.id, date: String(e.event_date).slice(0, 10), was: seen[e.id] }));
        if (moved.length > 0) return { handled: true, data: { nights: 0, in: 0, out: 0, moved }, error: null };
      }
      const now = new Date().toISOString();
      let inN = 0, out = 0, total = 0;
      for (const e of ctx.table('events').filter((x) => x.series_id === s.id && x.event_date >= today && live(x) && (!scope || scope.includes(x.id)))) {
        const r = ctx.table('event_members').find((x) => x.event_id === e.id && x.user_id === ctx.uid);
        if (!r) continue;
        total++;
        if (cant.includes(e.id)) { r.status = 'declined'; r.responded_at = now; r.decline_reason = r.decline_reason ?? 'residency'; }
        else if (['pending', 'invited', 'tentative', 'maybe'].includes(String(r.status || '').toLowerCase())) { r.status = 'confirmed'; r.responded_at = now; }
        if (r.status === 'confirmed') inN++;
        if (r.status === 'declined') out++;
      }
      // 263: no night left to answer is refused, not a false success.
      if (total === 0) return refuse('residency_invite_gone', 'P0002');
      ctx.persist();
      return { handled: true, data: { nights: total, in: inN, out }, error: null };
    }
    case 'bw_end_gig_series_preview':
    case 'bw_end_gig_series': {
      const s = series(args.p_series_id);
      if (!s || !ctx.isAdmin(s.band_id)) return refuse('residency_admins_only', '42501');
      const last = String(args.p_last_night || '');
      if (!last) return refuse('residency_until');
      const { cancel, kept, key } = endPlan(ctx, s, last);
      if (name === 'bw_end_gig_series_preview') return { handled: true, data: { cancelled: cancel.length, kept_dates: kept, plan_key: key }, error: null };
      // 263 (round 3, 4): only the plan confirmed, or nothing.
      if (args.p_plan_key !== key) return refuse('residency_plan_changed', '40001');
      cancel.forEach((e) => { e.status = 'cancelled'; });
      s.status = 'ended';
      // The latest night still on (a kept one after the cut, a night moved later).
      const on = ctx.table('events').filter((e) => e.series_id === s.id && e.band_id === s.band_id && live(e)).map((e) => String(e.event_date));
      s.end_date = [last, ...on].sort().pop() as string;
      ctx.persist();
      return { handled: true, data: { cancelled: cancel.length, kept_dates: kept }, error: null };
    }
    case 'bw_extend_gig_series_from': {
      // 263 (round 7): the first night the sheet showed, or nothing.
      const s = series(args.p_series_id);
      if (!s || !ctx.isAdmin(s.band_id)) return refuse('residency_admins_only', '42501');
      const { dates } = residencyDates({ weekdays: s.weekdays, startDate: extendStart(ctx, s), endDate: args.p_until ?? null, count: args.p_count ?? null });
      if (dates[0] !== args.p_first) return refuse('residency_plan_changed', '40001');
      return demoResidencyRpc('bw_extend_gig_series', args, ctx);
    }
    case 'bw_extend_gig_series': {
      const s = series(args.p_series_id);
      if (!s || !ctx.isAdmin(s.band_id)) return refuse('residency_admins_only', '42501');
      const from = extendStart(ctx, s);
      const { dates, error } = residencyDates({ weekdays: s.weekdays, startDate: from, endDate: args.p_until ?? null, count: args.p_count ?? null });
      if (error) return refuse(`residency_${error}`);
      const ids = addNights(ctx, s, dates);
      s.end_date = dates[dates.length - 1];
      s.status = 'active';
      ctx.persist();
      return { handled: true, data: { event_ids: ids, nights: ids.length, last: s.end_date }, error: null };
    }
  }
  return { handled: false };
}
