/**
 * What another band asks somebody who plays as a sub, for their own Home: the first to say yes gets
 * the gig, so it is said there and not only under Sub gigs. The answers are given in Sub gigs.
 */
import type { DeputyGig } from './services/deputies';
import { bandColorHex, defaultBandColor, type BandMark } from './bandColor';
import type { TurnEvent } from './yourTurn';

/** 'answer': no answer yet. 'confirm': something changed since a yes (or a maybe). Null: nothing waits. */
export function subWaits(g: DeputyGig): 'answer' | 'confirm' | null {
  if (g.closed || g.event_cancelled || g.status === 'cancelled') return null;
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

/** What waits for their word, for "Your turn". */
export const subAsks = (gigs: readonly DeputyGig[] | undefined): SubAsk[] =>
  (gigs ?? []).flatMap((g) => {
    const waits = subWaits(g);
    if (!waits) return [];
    return [{
      requestId: g.id,
      event: { id: g.id, title: g.event_title || '', date: day(g) || null, type: g.event_type === 'rehearsal' ? ('rehearsal' as const) : ('gig' as const), start: g.start_time, end: g.end_time, place: g.venue_name || g.venue_city || '' },
      bandName: g.band_name,
      changed: waits === 'confirm',
    }];
  });
