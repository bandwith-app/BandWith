import { supabase } from '@/lib/supabase';
import { nextDayOf } from '@/lib/recurrenceSkips';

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

// Every answer the server frees (292): all but "declined" (accepted,
// tentative, invited, available and the rest too: review of #736, M1).
const FREED = (status: unknown) => String(status ?? 'pending').trim().toLowerCase() !== 'declined';
const ENDED = new Set(['cancelled', 'canceled', 'completed']);

/** The band's gigs still to come (rehearsals left out) that count this member, soonest first. */
export async function listMemberGigsToCome(bandId: string, userId: string): Promise<{ data: MemberGig[]; error: unknown }> {
  try {
    const { data, error } = await supabase
      .from('event_members')
      .select('event_id, role, status, events!inner(id, title, event_date, is_recurring, recurrence_rule, status, event_type, band_id)')
      .eq('user_id', userId)
      // Only this band's events are read (review of #736, L2).
      .eq('events.band_id', bandId);
    if (error) return { data: [], error };
    const today = isoDay();
    const gigs = ((data || []) as any[])
      .filter((r) => r.events && String(r.events.band_id) === String(bandId))
      .filter((r) => FREED(r.status))
      .filter((r) => !ENDED.has(String(r.events.status || '').toLowerCase()))
      .filter((r) => String(r.events.event_type || 'gig').toLowerCase() !== 'rehearsal')
      .map((r) => ({
        eventId: String(r.event_id),
        title: String(r.events.title || ''),
        // A gig that repeats counts by its next date, as 292 does.
        date: nextDayOf(r.events, today),
        role: (r.role as string | null) || null,
      }))
      .filter((g) => !g.date || g.date.slice(0, 10) >= today)
      .sort((a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')));
    return { data: gigs, error: null };
  } catch (e) {
    return { data: [], error: e };
  }
}
