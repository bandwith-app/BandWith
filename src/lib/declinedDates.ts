/**
 * App 2.0 · Calendar: the coming dates I said no to. They are shown there and
 * only there (its list, its month, its search), quiet, with a way to change my
 * mind. Every other place that lists or counts my dates (Home, notices, conflicts, offline packs,
 * busy days) goes on leaving them out: lib/eventVisibility is unchanged.
 */
import { matchesBandFilter, type BandFilter } from '@/lib/bandFilter';
import { isQuoteEvent } from '@/lib/eventVisibility';
import { isCancelledGig } from '@/lib/eventStatus';
import { collapseSeries, collapseSeriesRows, type SeriesEntry, type SeriesSource } from '@/lib/series';
import type { GivenAnswer } from '@/lib/rowAnswer';

interface DatedEvent {
  eventId?: string;
  band_id?: string | null;
  seriesId?: string;
  title: string;
  date: string;
  time?: string;
  status?: string;
  eventType?: string;
  location?: string;
  cancelled?: boolean;
}

/** The calendar's type filter (All, Gigs, Rehearsals, Quotes, Drafts) on an event's status. */
export function passesTypeFilter(e: { status?: string; cancelled?: boolean }, filter: string): boolean {
  const s = e.status?.toUpperCase();
  if (filter === 'All' || filter === 'ALL') return true;
  if (filter === 'GIGS' || filter === 'Confirmed') return s === 'CONFIRMED' || s === 'COMPLETED' || isCancelledGig(e);
  if (filter === 'REHEARSALS' || filter === 'REHEARSAL' || filter === 'Rehearsal') return s === 'REHEARSAL';
  if (filter === 'QUOTES' || filter === 'QUOTE') return s === 'QUOTE' || s === 'QUOTED';
  // A cancelled gig is listed with the gigs, never as a draft.
  if (filter === 'DRAFTS' || filter === 'DRAFT') return (s === 'DRAFT' || s === 'PENDING') && !isCancelledGig(e);
  return false;
}

/**
 * The events I can't make, as the calendar's filters show them. A gig canceled
 * since, or a quote I may not see, has nothing left to change my mind about.
 */
export function declinedEventsOf<T extends DatedEvent>(
  events: readonly T[],
  ctx: {
    userId?: string | null;
    membersOf: (eventId: string) => ReadonlyArray<{ userId: string; status?: string }>;
    isAdminOfBand: (bandId?: string | null) => boolean;
    band: BandFilter;
    filter: string;
    /** Answers just given on a row: a no counts at once, whatever was read last. */
    given: Readonly<Record<string, GivenAnswer>>;
  },
): T[] {
  if (!ctx.userId) return [];
  return events.filter((e) => {
    if (!e.eventId || !e.band_id || e.cancelled || isCancelledGig(e)) return false;
    if (isQuoteEvent(e) && !ctx.isAdminOfBand(e.band_id)) return false;
    if (!matchesBandFilter(e.band_id, ctx.band) || !passesTypeFilter(e, ctx.filter)) return false;
    const me = ctx.membersOf(e.eventId).find((m) => m.userId === ctx.userId);
    return !!me && (me.status === 'declined' || ctx.given[e.eventId]?.answer === 'no');
  });
}

/** Their rows, still coming: a repeating rehearsal once, on its next date; a residency's nights once, with the next ones. */
export function declinedRowsOf<T extends DatedEvent & SeriesSource>(events: T[], today: string): SeriesEntry<T>[] {
  const coming = collapseSeries(events, today).filter((e) => e.seriesException?.kind !== 'cancelled' && e.date >= today);
  return collapseSeriesRows(coming, today, { keyOf: (e) => e.seriesId, dateOf: (e) => e.date })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
}
