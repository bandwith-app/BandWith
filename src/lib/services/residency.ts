/**
 * Gig residencies (migration 250). Every write is an RPC (one transaction):
 * the tables have no write grants. Fees come through bw_gig_series_fees: the
 * admins get the night fee and every musician's fee, a member only their own.
 */
import { supabase } from '@/lib/supabase';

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

/** Every night at once (all or nothing). Needs the network: there is no offline queue for it. */
export async function createResidency(bandId: string, series: NewResidency, lineup: ResidencyLineupRow[]): Promise<Result<CreatedResidency>> {
  const { data, error } = await supabase.rpc('bw_create_gig_series', {
    p_band_id: bandId,
    p_series: series,
    p_lineup: lineup.map((l) => ({ user_id: l.user_id, role: l.role ?? null, fee: l.fee ?? null })),
  });
  if (error) return fail(error);
  return { data: data as CreatedResidency, error: null };
}

export interface ResidencyChanges {
  start_time?: string | null;
  end_time?: string | null;
  night_fee?: number | null;
  lineup?: ResidencyLineupRow[];
}

export interface ResidencyUpdateCount {
  /** Upcoming nights (not cancelled). */
  nights: number;
  /** Nights that change. */
  changed: number;
  /** Nights edited on their own: they keep their values. */
  kept: number;
  kept_event_ids: string[];
}

/** "All upcoming nights": apply = false only counts, for the confirmation. */
export async function updateResidency(seriesId: string, changes: ResidencyChanges, apply: boolean, today: string): Promise<Result<ResidencyUpdateCount>> {
  const { data, error } = await supabase.rpc('bw_update_gig_series', { p_series_id: seriesId, p_changes: changes, p_apply: apply, p_today: today });
  if (error) return fail(error);
  return { data: data as ResidencyUpdateCount, error: null };
}

/** A member answers once: in for every night but the ones listed. */
export async function answerResidency(seriesId: string, cantMakeEventIds: string[], today: string): Promise<Result<{ nights: number; in: number; out: number }>> {
  const { data, error } = await supabase.rpc('bw_answer_gig_series', { p_series_id: seriesId, p_cant: cantMakeEventIds, p_today: today });
  if (error) return fail(error);
  return { data: data as { nights: number; in: number; out: number }, error: null };
}

/** End early: the nights after lastNight are cancelled, the ones up to it kept. */
export async function endResidency(seriesId: string, lastNight: string): Promise<Result<{ cancelled: number }>> {
  const { data, error } = await supabase.rpc('bw_end_gig_series', { p_series_id: seriesId, p_last_night: lastNight });
  if (error) return fail(error);
  return { data: data as { cancelled: number }, error: null };
}

/** More nights with the same pattern, after the last one. */
export async function extendResidency(seriesId: string, until: { endDate?: string | null; count?: number | null }): Promise<Result<{ event_ids: string[]; nights: number; last: string }>> {
  const { data, error } = await supabase.rpc('bw_extend_gig_series', { p_series_id: seriesId, p_until: until.endDate ?? null, p_count: until.count ?? null });
  if (error) return fail(error);
  return { data: data as { event_ids: string[]; nights: number; last: string }, error: null };
}
