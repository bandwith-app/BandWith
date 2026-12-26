/** The coming gigs with how each one's rider stands, for the Riders & stage page (2.0). */
import { supabase } from '../supabase';
import { todayLocal } from '@/lib/dates';
import { nextDayOf } from '@/lib/recurrenceSkips';
import { t } from '@/lib/i18n';
import type { ShowTimes } from '@/lib/showSchedule';
import { getEventRider, type EventRider } from './eventStage';

export interface RiderGig {
  id: string;
  title: string;
  date: string;
  venue: string | null;
  createdAt: string | null;
  createdBy: string | null;
  times: ShowTimes;
  /** An admin said this gig goes without one (307). */
  leftOut: boolean;
  rider: EventRider | null;
}

const COLUMNS = 'id, title, event_date, venue_name, created_at, created_by, load_in_time, soundcheck_time, start_time, time, end_time, event_type, status, is_recurring, recurrence_rule, not_needed';
/** Before 307. */
const OLD_COLUMNS = COLUMNS.replace(', not_needed', '');

/** Gigs asked about at a time: two short calls each. */
export const RIDER_GIGS = 12;

export async function listRiderGigs(bandId: string, today = todayLocal()): Promise<{ data: RiderGig[]; error: unknown }> {
  // A gig that repeats is one row, on its first night: those begun before today are read too.
  const read = async (columns: string) => {
    const mine = () => supabase.from('events').select(columns).eq('band_id', bandId);
    const [coming, begun] = await Promise.all([
      mine().gte('event_date', today).order('event_date', { ascending: true }).limit(200),
      mine().eq('is_recurring', true).lt('event_date', today).order('event_date', { ascending: false }).limit(200),
    ]);
    return { data: [...(coming.data ?? []), ...(begun.data ?? [])], error: coming.error ?? begun.error };
  };
  let res = await read(COLUMNS);
  if (res.error && /not_needed/.test(res.error.message ?? '')) res = await read(OLD_COLUMNS);
  if (res.error) return { data: [], error: res.error };
  const gigs = (res.data as any[])
    // Riders are a confirmed gig's: not a rehearsal's, nor a quote's.
    .filter((e) => (e.event_type || 'gig') === 'gig' && !['cancelled', 'canceled', 'tentative', 'quote', 'draft'].includes(String(e.status || '').toLowerCase()))
    // Its next night; a series that is over has none.
    .map((e) => ({ ...e, day: nextDayOf(e, today) ?? String(e.event_date).slice(0, 10) }))
    .filter((e) => e.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day))
    .slice(0, RIDER_GIGS);
  const riders = await Promise.all(gigs.map((e) => getEventRider(String(e.id))));
  const failed = riders.find((r) => r.error)?.error;
  if (failed) return { data: [], error: failed };
  return {
    data: gigs.map((e, i) => ({
      id: String(e.id),
      title: e.title || t('Untitled'),
      date: e.day,
      venue: e.venue_name ?? null,
      createdAt: e.created_at ?? null,
      createdBy: e.created_by ?? null,
      times: { loadIn: e.load_in_time, soundcheck: e.soundcheck_time, show: e.start_time || e.time, end: e.end_time },
      leftOut: Array.isArray(e.not_needed) && e.not_needed.includes('rider'),
      rider: riders[i].data,
    })),
    error: null,
  };
}
