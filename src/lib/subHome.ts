/**
 * What another band asks somebody who plays as a sub, for their own Home: the first to say yes gets
 * the gig, so it is said there and not only under Sub gigs. The answers are given in Sub gigs.
 */
import { placeToReach } from '@/lib/placeToReach';
import type { DeputyGig } from './services/deputies';
import { bandColorHex, defaultBandColor, type BandMark } from './bandColor';
import type { TurnEvent } from './yourTurn';
import type { EventData } from '@/app/components/dashboard/EventCard';

/** 'answer': no answer yet. 'confirm': something changed since a yes (or a maybe). Null: nothing waits. */
export function subWaits(g: DeputyGig): 'answer' | 'confirm' | null {
  if (g.closed || g.event_cancelled || g.status === 'cancelled' || g.waiting) return null;
  if (g.status === 'available' || g.status === 'maybe') return g.changes.length > 0 ? 'confirm' : null;
  return g.status === 'unavailable' ? null : 'answer';
}

const day = (g: DeputyGig) => String(g.event_date || '').slice(0, 10);

/** The gigs and rehearsals they said yes to, still ahead. */
const booked = (g: DeputyGig) => g.status === 'available' && !g.closed && !g.event_cancelled && !!day(g);

export interface SubEvent {
  id: string;
  sub: { requestId: string; band: BandMark };
  /** Not one of my bands: only so that it isn't read as personal. */
  band_id: string;
  title: string;
  event_type: 'gig' | 'rehearsal';
  status: 'confirmed';
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  load_in_time: string | null;
  soundcheck_time: string | null;
  venue_name: string | null;
  venue_city: string | null;
  venue_address: string | null;
  fee: number | null;
  currency: string | null;
}

const PREFIX = 'sub-';
const markOf = (name: string): BandMark => {
  const key = defaultBandColor(name);
  return { name, color: { key, hex: bandColorHex(key) } };
};
/** The request behind a date of Home's lists; null: a date of the app's own. */
export const subRequestOf = (eventId: string | null | undefined): string | null => (eventId?.startsWith(PREFIX) ? eventId.slice(PREFIX.length) : null);

/** Their dates as a sub, as Home lists any other. */
export const subEvents = (gigs: readonly DeputyGig[] | undefined): SubEvent[] =>
  (gigs ?? []).filter(booked).map((g) => ({
    id: `${PREFIX}${g.id}`,
    sub: { requestId: g.id, band: markOf(g.band_name) },
    band_id: `${PREFIX}${g.band_name}`,
    title: g.event_title || g.band_name,
    event_type: g.event_type === 'rehearsal' ? 'rehearsal' : 'gig',
    status: 'confirmed',
    event_date: day(g),
    start_time: g.start_time,
    end_time: g.end_time,
    load_in_time: g.load_in_time,
    soundcheck_time: g.soundcheck_time,
    venue_name: g.venue_name,
    venue_city: g.venue_city,
    venue_address: g.venue_address,
    fee: g.fee,
    currency: g.currency,
  }));

export interface SubAsk {
  requestId: string;
  event: TurnEvent;
  bandName: string;
  /** Said yes already, and something changed since. */
  changed: boolean;
}

const subGoTo = (g: DeputyGig) => {
  const goTo = g.event_type === 'rehearsal' ? '' : placeToReach({ venue: g.venue_name, address: g.venue_address, city: g.venue_city });
  return goTo ? { goTo } : {};
};

/** What waits for their word, for "Your turn". */
export const subAsks = (gigs: readonly DeputyGig[] | undefined): SubAsk[] =>
  (gigs ?? []).flatMap((g) => {
    const waits = subWaits(g);
    if (!waits) return [];
    return [{
      requestId: g.id,
      event: { id: g.id, title: g.event_title || '', date: day(g) || null, type: g.event_type === 'rehearsal' ? ('rehearsal' as const) : ('gig' as const), start: g.start_time, end: g.end_time, place: g.venue_name || g.venue_city || '', ...subGoTo(g) },
      bandName: g.band_name,
      changed: waits === 'confirm',
    }];
  });

/** A sub's dates in their own Calendar: the ones they said yes to, and those that still wait for a word. */
export const subCalendar = (gigs: readonly DeputyGig[] | undefined): EventData[] =>
  (gigs ?? []).flatMap((g): EventData[] => {
    const yes = booked(g);
    const waits = subWaits(g);
    const maybe = g.status === 'maybe' && !g.closed && !g.event_cancelled;
    if (!day(g) || !(yes || waits || maybe)) return [];
    const rehearsal = g.event_type === 'rehearsal';
    let n = 13;
    for (let i = 0; i < g.id.length; i++) n = (n * 31 + g.id.charCodeAt(i)) | 0;
    return [{
      id: -Math.abs(n || 1),
      eventId: `${PREFIX}${g.id}`,
      band_id: `${PREFIX}${g.band_name}`,
      band_name: g.band_name,
      title: g.event_title || g.band_name,
      // Asked only: a possible date, never booked.
      status: !yes ? 'TENTATIVE' : rehearsal ? 'REHEARSAL' : 'CONFIRMED',
      eventType: rehearsal ? 'rehearsal' : 'gig',
      date: day(g),
      time: (g.start_time || '').slice(0, 5),
      timeSet: !!g.start_time,
      endTime: g.end_time ? g.end_time.slice(0, 5) : undefined,
      location: [g.venue_name, g.venue_city].filter(Boolean).join(', '),
      venueName: g.venue_name || undefined,
      venueCity: g.venue_city || undefined,
      price: g.fee ? String(g.fee) : '',
      currency: g.currency || undefined,
      members: [],
      color: '',
      myAnswer: waits ? 'ask' : yes ? 'in' : undefined,
      subOf: { requestId: g.id, band: markOf(g.band_name), asked: !yes, maybe: maybe || undefined },
    }];
  });

/** What makes their day busy, said to them alone: only what they said yes to. */
export const subClashes = (gigs: readonly DeputyGig[] | undefined): EventData[] => subCalendar(gigs).filter((e) => !e.subOf!.asked);
