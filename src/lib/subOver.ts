/**
 * A sub's gig or rehearsal that has been played. The server closes a request a day or more later (and
 * would still take an answer until then), so the screens go by the clock too: over as the band's own
 * gigs are over, and not while a night past midnight is still on. A sub isn't sent the band's time zone:
 * the phone's clock is the only one here.
 */
import { stillOn } from './upcomingList';

export interface SubTimes {
  event_date: string | null;
  start_time?: string | null;
  end_time?: string | null;
  /** A repeating rehearsal: its date is the next one, so only its last day ends it. */
  repeats?: { until?: string | null } | null;
}

export function subOver(g: SubTimes, now: Date = new Date()): boolean {
  const day = g.repeats ? g.repeats.until : g.event_date;
  return !!day && !stillOn({ event_date: day.slice(0, 10), start_time: g.start_time, end_time: g.end_time }, now);
}
