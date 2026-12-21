import { supabase } from '@/lib/supabase';

/**
 * Dec 20 feedback, case 192: before a member leaves the lineup of the band
 * (removed by an admin), the admin sees the gigs still to come that count
 * them. Migration 292 frees those spots on the server (the member's answer
 * becomes "declined", so "Find a sub" shows on each gig) and tells the other
 * admins (289).
 */
export interface MemberGig {
  eventId: string;
  title: string;
  /** yyyy-mm-dd, or null for a date not set yet. */
  date: string | null;
  /** The part they play on that gig ("Bass"), when the lineup says it. */
  role: string | null;
}

const isoDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const LIVE_ANSWER = new Set(['confirmed', 'pending', 'maybe']);
const ENDED = new Set(['cancelled', 'canceled', 'completed']);

/** The band's gigs still to come (rehearsals left out) that count this member, soonest first. */
export async function listMemberGigsToCome(bandId: string, userId: string): Promise<{ data: MemberGig[]; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('event_members')
      .select('event_id, role, status, events!inner(id, title, event_date, status, event_type, band_id)')
      // The band is checked below, not with a filter on the embedded events
      // (the demo client reads a dotted column as the row's own).
      .eq('user_id', userId);
    if (error) return { data: [], error };
    const today = isoDay();
    const gigs = ((data || []) as any[])
      .filter((r) => r.events && String(r.events.band_id) === String(bandId))
      .filter((r) => LIVE_ANSWER.has(String(r.status || 'pending')))
      .filter((r) => !ENDED.has(String(r.events.status || '').toLowerCase()))
      .filter((r) => String(r.events.event_type || 'gig').toLowerCase() !== 'rehearsal')
      .map((r) => ({
        eventId: String(r.event_id),
        title: String(r.events.title || ''),
        date: (r.events.event_date as string | null) ?? null,
        role: (r.role as string | null) || null,
      }))
      .filter((g) => !g.date || g.date.slice(0, 10) >= today)
      .sort((a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')));
    return { data: gigs, error: null };
  } catch (e) {
    return { data: [], error: e };
  }
}
