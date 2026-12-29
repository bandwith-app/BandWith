/**
 * Gig residencies (migration 250). Every write is an RPC (one transaction):
 * the tables have no write grants. Fees come through bw_gig_series_fees: the
 * admins get the night fee and every musician's fee, a member only their own.
 */
import { supabase } from '@/lib/supabase';
import { readInChunks } from '@/lib/services/allPages';
import { personName } from '@/lib/personName';
import { sessionUserId } from '@/lib/sessionUser';
import { getEventPrivate } from './eventPrivate';
import { keepSaid } from './gigPayment';

export interface GigSeries {
  id: string;
  band_id: string;
  title: string;
  venue_name: string | null;
  venue_address: string | null;
  venue_city: string | null;
  weekdays: number[];
  start_time: string | null;
  end_time: string | null;
  start_date: string;
  end_date: string | null;
  currency: string | null;
  notes: string | null;
  status: 'active' | 'ended';
  created_by: string | null;
}

export interface GigSeriesMember {
  series_id: string;
  user_id: string;
  role: string | null;
}

export interface GigSeriesFees {
  series_id: string;
  /** The venue's fee per night: admins only (null for a member). */
  night_fee: number | null;
  /** Admins: every musician; a member: their own row only. */
  fees: { user_id: string; fee: number | null }[];
}

export interface ResidencyLineupRow {
  user_id: string;
  role?: string | null;
  fee?: number | null;
}

export interface NewResidency {
  title?: string;
  venue_name?: string | null;
  venue_address?: string | null;
  venue_city?: string | null;
  weekdays: number[];
  start_time?: string | null;
  end_time?: string | null;
  start_date: string;
  end_date?: string | null;
  count?: number | null;
  night_fee?: number | null;
  currency?: string | null;
  notes?: string | null;
  /** "For the band" (359): the gig columns every night is made with. */
  for_band?: Record<string, unknown>;
}

/** Columns of gig_series members may read (night_fee is not one). */
export const GIG_SERIES_COLUMNS =
  'id, band_id, title, venue_name, venue_address, venue_city, weekdays, start_time, end_time, start_date, end_date, currency, notes, status, created_by';

type Result<T> = { data: T | null; error: Error | null };
const fail = <T>(error: { message?: string } | null | undefined): Result<T> => ({ data: null, error: new Error(error?.message || 'error') });

/** The band's residencies with their default lineups (who and which role). */
export async function listGigSeries(bandIds: string[]): Promise<Result<{ series: GigSeries[]; members: GigSeriesMember[] }>> {
  const ids = [...new Set(bandIds.filter(Boolean))];
  if (ids.length === 0) return { data: { series: [], members: [] }, error: null };
  const { data, error } = await supabase.from('gig_series').select(GIG_SERIES_COLUMNS).in('band_id', ids);
  if (error) return fail(error);
  const series = (data || []).map((s: any) => ({ ...s, weekdays: (s.weekdays || []).map(Number) })) as GigSeries[];
  if (series.length === 0) return { data: { series, members: [] }, error: null };
  const m = await supabase.from('gig_series_members').select('series_id, user_id, role').in('series_id', series.map((s) => s.id));
  if (m.error) return fail(m.error);
  return { data: { series, members: (m.data || []) as GigSeriesMember[] }, error: null };
}

export async function getGigSeriesFees(seriesIds: string[]): Promise<Result<GigSeriesFees[]>> {
  const ids = [...new Set(seriesIds.filter(Boolean))];
  if (ids.length === 0) return { data: [], error: null };
  const { data, error } = await supabase.rpc('bw_gig_series_fees', { p_series_ids: ids });
  if (error) return fail(error);
  const rows = (Array.isArray(data) ? data : []).map((r: any) => ({
    series_id: String(r.series_id),
    night_fee: r.night_fee == null ? null : Number(r.night_fee),
    fees: (Array.isArray(r.fees) ? r.fees : []).map((f: any) => ({ user_id: String(f.user_id), fee: f.fee == null ? null : Number(f.fee) })),
  }));
  return { data: rows, error: null };
}

export interface CreatedResidency {
  series_id: string;
  event_ids: string[];
  nights: number;
  first: string;
  last: string;
}

/**
 * A residency RPC with its request id (260): the server does a request id
 * once, so a retry after a lost answer makes nothing twice. A database that
 * has no p_request_id yet (PostgREST PGRST202: no such signature) gets the
 * call as before it.
 */
async function rpcOnce(name: string, args: Record<string, unknown>, requestId?: string) {
  if (!requestId) return supabase.rpc(name, args);
  const r = await supabase.rpc(name, { ...args, p_request_id: requestId });
  return r.error && (r.error as { code?: string }).code === 'PGRST202' ? supabase.rpc(name, args) : r;
}

/**
 * Every night at once (all or nothing). Needs the network: there is no offline queue for it.
 * `requestId` (useRequestId): the same on a retry, so the residency is made once.
 */
export async function createResidency(bandId: string, series: NewResidency, lineup: ResidencyLineupRow[], requestId?: string): Promise<Result<CreatedResidency>> {
  const { data, error } = await rpcOnce(
    'bw_create_gig_series',
    {
      p_band_id: bandId,
      p_series: series,
      p_lineup: lineup.map((l) => ({ user_id: l.user_id, role: l.role ?? null, fee: l.fee ?? null })),
    },
    requestId,
  );
  if (error) return fail(error);
  return { data: data as CreatedResidency, error: null };
}

export interface ResidencyChanges {
  start_time?: string | null;
  end_time?: string | null;
  night_fee?: number | null;
  lineup?: ResidencyLineupRow[];
  /** The count's plan_key, sent with the change: 263 does that plan or nothing (`residency_plan_changed`). */
  plan_key?: string;
  /** The defaults' key the editor was opened with (LoadedResidency.defaults_key): another admin's save since refuses it. */
  defaults_key?: string;
}

export interface ResidencyUpdateCount {
  /** Upcoming nights (not cancelled). */
  nights: number;
  /** Nights that change. */
  changed: number;
  /** Nights edited on their own: they keep their values. */
  kept: number;
  kept_event_ids: string[];
  /** What this count showed, to confirm the change with (263, Codex round 4). */
  plan_key?: string;
}

/** "All upcoming nights": apply = false only counts, for the confirmation. */
export async function updateResidency(seriesId: string, changes: ResidencyChanges, apply: boolean, today: string): Promise<Result<ResidencyUpdateCount>> {
  const { data, error } = await supabase.rpc('bw_update_gig_series', { p_series_id: seriesId, p_changes: changes, p_apply: apply, p_today: today });
  if (error) return fail(error);
  return { data: data as ResidencyUpdateCount, error: null };
}

/**
 * Case 103 (Dec 20 feedback): a night that moved while I was answering. `seen` is the day each
 * night had on my screen (event id → YYYY-MM-DD); 289's bw_answer_gig_series_seen writes nothing
 * when one of them is on another day now, and says which (`moved`): the screen shows the new day
 * and asks again. A database before 289 is answered as before.
 */
export type ResidencySeen = Record<string, string>;
export interface ResidencyMovedNight { id: string; date: string; was: string }
export type ResidencyAnswer = { nights: number; in: number; out: number; moved?: ResidencyMovedNight[] };

async function answerSeen(seriesId: string, scope: string[] | null, cant: string[], today: string, seen: ResidencySeen): Promise<Result<ResidencyAnswer> | null> {
  const { data, error } = await supabase.rpc('bw_answer_gig_series_seen', {
    p_series_id: seriesId,
    p_event_ids: scope,
    p_cant: cant,
    p_today: today,
    p_seen: seen,
  });
  if (error && (error as { code?: string }).code === 'PGRST202') return null;
  if (error) return fail(error);
  const out = (data || {}) as ResidencyAnswer & { moved?: ResidencyMovedNight[] | null };
  if (Array.isArray(out.moved) && out.moved.length > 0) return { data: { nights: 0, in: 0, out: 0, moved: out.moved }, error: null };
  return { data: { nights: out.nights, in: out.in, out: out.out }, error: null };
}

/**
 * The same answer again: the app was closed before it heard the first one was saved. Every night already has it, so
 * nothing is written and the admins, told then, are not told twice. Null: something to answer, or it can't be read.
 */
async function savedAlready(seriesId: string, scope: string[] | null, cant: string[], today: string, seen?: ResidencySeen): Promise<ResidencyAnswer | null> {
  try {
    const me = await sessionUserId();
    if (!me) return null;
    const { data, error } = await supabase.from('event_members').select('status, event_id, events!inner(series_id, event_date, status)')
      .eq('user_id', me).eq('events.series_id', seriesId).gte('events.event_date', today);
    if (error || !Array.isArray(data)) return null;
    const nights = (data as unknown as { status: string | null; event_id: string; events: { event_date: string; status: string | null } }[])
      .filter((n) => (!scope || scope.includes(n.event_id)) && !/^cancell?ed$/i.test(n.events.status ?? ''));
    const is = (n: { status: string | null }, as: string) => (n.status ?? '').toLowerCase() === as;
    // A night on another day than the one shown is asked again (289).
    if (nights.some((n) => seen?.[n.event_id] && String(n.events.event_date).slice(0, 10) !== seen[n.event_id])) return null;
    if (!nights.every((n) => is(n, 'declined') || (is(n, 'confirmed') && !cant.includes(n.event_id)))) return null;
    const going = nights.filter((n) => is(n, 'confirmed')).length;
    // None to answer, or Going on nights all declined before: the server says it.
    if (!nights.length || (!going && !cant.length)) return null;
    return { nights: nights.length, in: going, out: nights.length - going };
  } catch {
    return null;
  }
}

/** A member answers once: in for every night but the ones listed. */
export async function answerResidency(seriesId: string, cantMakeEventIds: string[], today: string, seen?: ResidencySeen): Promise<Result<ResidencyAnswer>> {
  const already = await savedAlready(seriesId, null, cantMakeEventIds, today, seen);
  if (already) return { data: already, error: null };
  if (seen && Object.keys(seen).length > 0) {
    const r = await answerSeen(seriesId, null, cantMakeEventIds, today, seen);
    if (r) return r;
  }
  const { data, error } = await supabase.rpc('bw_answer_gig_series', { p_series_id: seriesId, p_cant: cantMakeEventIds, p_today: today });
  if (error) return fail(error);
  return { data: data as { nights: number; in: number; out: number }, error: null };
}

/**
 * One invite's answer (263, Codex delta 12-17 H10): only the invite's nights
 * (`eventIds`, its data.event_ids) change; those in `cant` are out, the others
 * still waiting are in. The whole series is answerResidency. `seen`: case 103.
 */
export async function answerResidencyInvite(
  seriesId: string,
  eventIds: string[],
  cantMakeEventIds: string[],
  today: string,
  seen?: ResidencySeen,
): Promise<Result<ResidencyAnswer>> {
  const already = await savedAlready(seriesId, eventIds, cantMakeEventIds, today, seen);
  if (already) return { data: already, error: null };
  if (seen && Object.keys(seen).length > 0) {
    const r = await answerSeen(seriesId, eventIds, cantMakeEventIds, today, seen);
    if (r) return r;
  }
  const { data, error } = await supabase.rpc('bw_answer_gig_series_invite', {
    p_series_id: seriesId,
    p_event_ids: eventIds,
    p_cant: cantMakeEventIds,
    p_today: today,
  });
  if (error) return fail(error);
  return { data: data as { nights: number; in: number; out: number }, error: null };
}

/** What end early does (263): the nights cancelled (their ids go back with the confirmation), and the dates after the last night that stay on. */
export interface ResidencyEndPlan {
  cancelled: number;
  kept_dates: string[];
  /** Each night after the cut with its date and whether it's cancelled, as one key: sent with the confirmation. */
  plan_key: string;
}

/** End early, as the server would do it now (263's bw_end_gig_series_preview): the sheet's count. */
export async function previewEndResidency(seriesId: string, lastNight: string): Promise<Result<ResidencyEndPlan>> {
  const { data, error } = await supabase.rpc('bw_end_gig_series_preview', { p_series_id: seriesId, p_last_night: lastNight });
  if (error) return fail(error);
  const d = (data || {}) as Partial<ResidencyEndPlan>;
  return {
    data: { cancelled: Number(d.cancelled ?? 0), kept_dates: (d.kept_dates ?? []).map(String), plan_key: String(d.plan_key ?? '') },
    error: null,
  };
}

/**
 * End early: the plan the admin confirmed (the preview's plan_key) is done,
 * and only if it is unchanged (`residency_plan_changed` otherwise: nothing
 * changes, the sheet counts again).
 */
export async function endResidency(seriesId: string, lastNight: string, planKey: string): Promise<Result<{ cancelled: number }>> {
  // The nights it calls off, for what an admin had said came in of a deposit.
  const { data: after, error: unread } = await supabase.from('events').select('id').eq('series_id', seriesId).gt('event_date', lastNight).neq('status', 'cancelled').limit(1000);
  if (unread) return fail(unread);
  const res: { error: unknown; data?: unknown } = await keepSaid((after ?? []).map((n) => String(n.id)), 'calledOff', async () =>
    supabase.rpc('bw_end_gig_series', { p_series_id: seriesId, p_last_night: lastNight, p_plan_key: planKey }));
  if (res.error) return fail(res.error as { message: string });
  return { data: res.data as { cancelled: number }, error: null };
}

/** More nights with the same pattern, after the last one. `requestId`: the same on a retry, so they are added once. */
export async function extendResidency(
  seriesId: string,
  until: { endDate?: string | null; count?: number | null },
  requestId?: string,
  /** The first night the sheet showed (263 rev 8): another one on the server is refused (`residency_plan_changed`). */
  first?: string,
): Promise<Result<{ event_ids: string[]; nights: number; last: string }>> {
  const { data, error } = first
    ? await rpcOnce('bw_extend_gig_series_from', { p_series_id: seriesId, p_first: first, p_until: until.endDate ?? null, p_count: until.count ?? null }, requestId)
    : await rpcOnce('bw_extend_gig_series', { p_series_id: seriesId, p_until: until.endDate ?? null, p_count: until.count ?? null }, requestId);
  if (error) return fail(error);
  return { data: data as { event_ids: string[]; nights: number; last: string }, error: null };
}

export interface ResidencyNightRow {
  id: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  status: string | null;
  title: string | null;
  venue_name: string | null;
  setlist_id: string | null;
  lineup: { user_id: string; status: string | null; role: string | null }[];
  /** Members a deputy said yes for (admins see deputy requests). */
  deputies_for: string[];
  /** Admins: the venue's fee for the night; a member: their own fee. */
  fee: number | null;
  /** Admins: the venue paid; a member: they were paid. */
  paid: boolean | null;
}

export interface LoadedResidency {
  series: GigSeries;
  members: GigSeriesMember[];
  fees: GigSeriesFees | null;
  nights: ResidencyNightRow[];
  /** The band's time zone (null: New York), for the band's today. */
  time_zone: string | null;
  /** Admins: the key of the defaults loaded here (263 bw_gig_series_defaults), sent with edit all. */
  defaults_key?: string | null;
  /**
   * Dec 20 feedback #100: the names of the residency's own band's members
   * (user id → name), whatever band is selected in the app.
   */
  names?: Record<string, string>;
}

/** Everything the residency page shows: the series, its nights with their lineups, money as the caller may see it. */
export async function loadResidency(seriesId: string, opts: { admin: boolean; userId?: string | null }): Promise<Result<LoadedResidency>> {
  const { data: s, error } = await supabase.from('gig_series').select(GIG_SERIES_COLUMNS).eq('id', seriesId).maybeSingle();
  if (error) return fail(error);
  if (!s) return fail({ message: 'residency_not_found' });
  const series = { ...(s as any), weekdays: ((s as any).weekdays || []).map(Number) } as GigSeries;
  const [m, f, ev, band, people] = await Promise.all([
    supabase.from('gig_series_members').select('series_id, user_id, role').eq('series_id', seriesId),
    getGigSeriesFees([seriesId]),
    supabase
      .from('events')
      .select('id, event_date, start_time, end_time, status, title, venue_name, setlist_id')
      .eq('series_id', seriesId)
      // Codex re-review 12-17 (H3): only the series' own band's nights.
      .eq('band_id', series.band_id)
      .order('event_date', { ascending: true }),
    // Codex round 4 (#701): the band's today, as the server counts it.
    supabase.from('bands').select('time_zone').eq('id', series.band_id).maybeSingle(),
    // Dec 20 feedback #100: the names of the band that plays it.
    supabase.from('band_members').select('user_id, profile:profiles (id, email, full_name)').eq('band_id', series.band_id).eq('is_active', true),
  ]);
  if ((people as any)?.error) return fail((people as any).error);
  const names: Record<string, string> = {};
  for (const r of ((people as any)?.data || []) as any[]) {
    if (r.user_id) names[r.user_id] = personName(r.profile);
  }
  if (m.error) return fail(m.error);
  // Codex round 6 (#701): a band that can't be read is an error, never New York's today.
  if ((band as any)?.error) return fail((band as any).error);
  if (ev.error) return fail(ev.error);
  // Admins edit the fees from here: blank fees would save as $0 on every upcoming night.
  if (opts.admin && f.error) return fail(f.error);
  const rows = (ev.data || []) as any[];
  const ids = rows.map((r) => r.id as string);
  const [lu, dep, money] = await Promise.all([
    ids.length ? supabase.from('event_members').select('event_id, user_id, status, role').in('event_id', ids) : Promise.resolve({ data: [], error: null }),
    ids.length && opts.admin
      ? supabase.from('deputy_requests').select('event_id, replaces_user_id, status').in('event_id', ids)
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? opts.admin
        ? readInChunks<any>(ids, (chunk) => supabase.rpc('bw_event_private', { p_event_ids: chunk }) as any)
        : readInChunks<any>(ids, (chunk) => supabase.rpc('bw_event_member_money', { p_event_ids: chunk }) as any, 200)
      : Promise.resolve({ data: [], error: null }),
  ]);
  // Codex 12-18 F6: a lineup that can't be read is an error (the page offers a retry), never a
  // residency with no nights (a member's nights are the ones they're on).
  if ((lu as any).error) return fail((lu as any).error);
  const lineupOf = new Map<string, LoadedResidency['nights'][number]['lineup']>();
  for (const r of ((lu as any).data || []) as any[]) {
    const list = lineupOf.get(r.event_id) ?? [];
    list.push({ user_id: r.user_id, status: r.status ?? null, role: r.role ?? null });
    lineupOf.set(r.event_id, list);
  }
  const depOf = new Map<string, string[]>();
  for (const r of ((dep as any).data || []) as any[]) {
    if (r.status !== 'available' || !r.replaces_user_id) continue;
    depOf.set(r.event_id, [...(depOf.get(r.event_id) ?? []), r.replaces_user_id]);
  }
  const moneyOf = new Map<string, { fee: number | null; paid: boolean | null }>();
  for (const r of ((money as any).data || []) as any[]) {
    if (opts.admin) {
      const p = r.private || {};
      moneyOf.set(r.event_id, { fee: p.fee == null ? null : Number(p.fee), paid: String(p.payment_status || '').toLowerCase() === 'paid' });
    } else if (!opts.userId || r.user_id === opts.userId) {
      moneyOf.set(r.event_id, { fee: r.fee == null ? null : Number(r.fee), paid: !!r.paid_at });
    }
  }
  // Final total audit 12-18 #12: a member sees the nights they are on (taken off one, it
  // isn't theirs to answer, and it showed as "Not answered"); admins see every night.
  const theirs = (id: string) =>
    opts.admin || !opts.userId || (lineupOf.get(id) ?? []).some((l) => l.user_id === opts.userId && String(l.status ?? '').toLowerCase() !== 'removed');
  const nights = rows.filter((r) => theirs(r.id)).map((r) => ({
    id: r.id,
    date: String(r.event_date).slice(0, 10),
    start_time: r.start_time ?? null,
    end_time: r.end_time ?? null,
    status: r.status ?? null,
    title: r.title ?? null,
    venue_name: r.venue_name ?? null,
    setlist_id: r.setlist_id ?? null,
    lineup: lineupOf.get(r.id) ?? [],
    deputies_for: depOf.get(r.id) ?? [],
    fee: moneyOf.get(r.id)?.fee ?? null,
    paid: moneyOf.get(r.id)?.paid ?? null,
  }));
  const timeZone = ((band as any)?.data?.time_zone as string | null | undefined) ?? null;
  let members = (m.data || []) as GigSeriesMember[];
  let fees = f.data?.[0] ?? null;
  let defaultsKey: string | null = null;
  if (opts.admin) {
    // Codex round 6, 7 (#701): edit all carries the defaults it was opened
    // with; its times, fees and lineup come with their key from one snapshot.
    const d = await supabase.rpc('bw_gig_series_defaults', { p_series_id: seriesId });
    if (d.error) return fail(d.error);
    const snap = (d.data || {}) as { key?: string; start_time?: string | null; end_time?: string | null; night_fee?: number | null; members?: { user_id: string; role: string | null; fee: number | null }[] };
    const people = snap.members ?? [];
    defaultsKey = snap.key ?? null;
    series.start_time = snap.start_time ?? null;
    series.end_time = snap.end_time ?? null;
    members = people.map((p) => ({ series_id: seriesId, user_id: p.user_id, role: p.role ?? null })) as GigSeriesMember[];
    fees = { series_id: seriesId, night_fee: snap.night_fee == null ? null : Number(snap.night_fee), fees: people.map((p) => ({ user_id: p.user_id, fee: p.fee == null ? null : Number(p.fee) })) } as GigSeriesFees;
  }
  return { data: { series, members, fees, nights, time_zone: timeZone, defaults_key: defaultsKey, names }, error: null };
}

/** Admins: the venue paid these nights (or not). A plain update: no notice goes out. */
export async function markNightsPaid(eventIds: string[], paid: boolean, today: string): Promise<{ error: Error | null }> {
  if (eventIds.length === 0) return { error: null };
  // What an admin had said of a night's deposit stays said (setGigPaid's rule).
  const { error } = await keepSaid(eventIds, paid ? 'paid' : 'notPaid', async () =>
    supabase
      .from('events')
      .update(paid ? { payment_status: 'paid', paid_on: today } : { payment_status: 'pending', paid_on: null })
      .in('id', eventIds));
  return { error: error ? new Error((error as { message?: string }).message) : null };
}

/**
 * Admins: a night cancelled by mistake, back on (Dec 20 feedback #99). Only a
 * cancelled night; 0 rows (not an admin, or not cancelled any more) is an
 * error, never "back on". The lineup is told it is on again (290).
 */
export async function restoreNight(eventId: string): Promise<{ error: Error | null }> {
  const { data, error } = await supabase
    .from('events')
    .update({ status: 'confirmed' })
    .eq('id', eventId)
    .eq('status', 'cancelled')
    .select('id');
  if (error) return { error: error as unknown as Error };
  if (!data?.length) return { error: new Error('night_not_restored') };
  return { error: null };
}

/** Admins: cancel one night (the band is told as for any gig). */
export async function cancelNight(eventId: string): Promise<{ error: Error | null }> {
  // Read back: a refused write (0 rows) is not "cancelled".
  const { error } = await keepSaid([eventId], 'calledOff', async () => {
    const { data, error: refused } = await supabase.from('events').update({ status: 'cancelled' }).eq('id', eventId).select('id');
    return { error: refused ?? (data?.length ? null : new Error('night_not_cancelled')) };
  });
  return { error: (error as Error | null) ?? null };
}

/**
 * The upcoming residency nights that need attention in lists: someone on the
 * lineup said they can't make it and no deputy said yes yet. (Deputy answers
 * are read where the caller may read them; a member sees the night until it's
 * covered from their own lineup view.)
 */
export async function residencyProblemNights(eventIds: string[]): Promise<Set<string>> {
  if (eventIds.length === 0) return new Set();
  const [out, dep] = await Promise.all([
    supabase.from('event_members').select('event_id, user_id').in('event_id', eventIds).eq('status', 'declined'),
    supabase.from('deputy_requests').select('event_id, replaces_user_id').in('event_id', eventIds).eq('status', 'available'),
  ]);
  const covered = new Set(((dep.data || []) as any[]).map((r) => `${r.event_id}:${r.replaces_user_id}`));
  const ids = new Set<string>();
  for (const r of (out.data || []) as any[]) if (!covered.has(`${r.event_id}:${r.user_id}`)) ids.add(r.event_id);
  return ids;
}
