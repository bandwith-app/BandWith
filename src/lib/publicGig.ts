/**
 * A gig's public side: what may go on its share card and on its public page
 * (bandwith.fun/g/<code>), and the `public_gigs` row behind them (226).
 *
 * A shared card cannot be taken back: it stays in other people's chats and
 * caches. So everything public is built here, from `PublicGigSource`, which
 * has no room for a fee, a note, the client, a street address or the members.
 */
import { supabase } from '@/lib/supabase';
import { intlLocale, t } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import type { ShareCardData } from '@/lib/shareCard';

export const PUBLIC_GIG_HOST = 'bandwith.fun';

/** Longest public title (the column's own limit). */
export const PUBLIC_TITLE_MAX = 80;

/** The only fields of a gig that are ever public. */
export interface PublicGigSource {
  band: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM; null when the gig has no start time yet. */
  start: string | null;
  venue: string | null;
  city: string | null;
}

/** The gig as the app holds it: only the listed fields are read. */
export interface GigLike {
  title: string;
  date: string;
  time?: string;
  timeSet?: boolean;
  band_name?: string;
  venueName?: string;
  venueCity?: string;
}

export function publicGigSource(gig: GigLike, bandName?: string | null): PublicGigSource {
  const clean = (v?: string | null) => {
    const s = (v ?? '').trim();
    return s && s.toUpperCase() !== 'TBD' ? s : null;
  };
  const start = gig.timeSet === false ? null : /^\d{1,2}:\d{2}/.test(gig.time ?? '') ? (gig.time as string).slice(0, 5) : null;
  return {
    band: clean(bandName) ?? clean(gig.band_name) ?? '',
    title: gig.title.trim(),
    date: gig.date.slice(0, 10),
    start,
    venue: clean(gig.venueName),
    city: clean(gig.venueCity),
  };
}

/** Private occasions: the venue stays off the card until the band says otherwise. */
const PRIVATE_OCCASIONS = new Set(['wedding', 'private', 'corporate']);
export const defaultShowVenue = (eventType?: string | null) => !PRIVATE_OCCASIONS.has((eventType ?? '').toLowerCase());

export interface ShareEligibility {
  /** The app's status of the event ('CONFIRMED', 'QUOTE', 'REHEARSAL'…). */
  status?: string;
  /** events.event_type */
  eventType?: string | null;
  bandId?: string | null;
  eventId?: string | null;
  isPast: boolean;
}

/** Only a band's confirmed gig that is still to come: never a rehearsal, a quote, a draft, a hold or a personal gig. */
export function isShareableGig(e: ShareEligibility): boolean {
  if (!e.bandId || !e.eventId || !/^[0-9a-f-]{36}$/i.test(e.eventId)) return false;
  if (e.isPast) return false;
  if ((e.status ?? '').toUpperCase() !== 'CONFIRMED') return false;
  return (e.eventType ?? '').toLowerCase() !== 'rehearsal';
}

/** Admins share any shareable gig; members only once an admin made it public. */
export const canShareGig = (role: { isAdmin: boolean }, link: PublicGig | null): boolean => role.isAdmin || !!link?.isPublic;

/** The link as people read it, without the scheme. */
export const publicGigShortUrl = (code?: string | null) => (code ? `${PUBLIC_GIG_HOST}/g/${code}` : PUBLIC_GIG_HOST);

/** The link that is shared: it says where the visit came from (no personal data). */
export const publicGigUrl = (code: string) => `https://${PUBLIC_GIG_HOST}/g/${code}?utm_source=share&utm_campaign=gig`;

export interface PublicGigOptions {
  /** The band's public title for this gig; empty = the gig's own title. */
  title?: string | null;
  showVenue: boolean;
  /** The gig's code, when its page is public. */
  code?: string | null;
  /** BCP 47 tag for the date and the time; the app's language by default. */
  locale?: string;
}

export interface PublicGigFields {
  card: ShareCardData;
  /** Text that goes with the image: title, band, when, where and the link. */
  caption: string;
}

export function publicGigFields(source: PublicGigSource, options: PublicGigOptions): PublicGigFields {
  const locale = options.locale ?? intlLocale();
  const day = parseLocalDate(source.date);
  const title = (options.title ?? '').trim().slice(0, PUBLIC_TITLE_MAX) || source.title;
  const venue = options.showVenue ? (source.venue ?? '') : '';
  const city = source.city ?? '';

  const date = day.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
  let time = '';
  if (source.start) {
    const [h, m] = source.start.split(':').map(Number);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
    time = at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  }
  const when = time ? `${date} · ${time}` : date;
  const month = day.toLocaleDateString(locale, { month: 'short' }).replace(/\.$/, '').toUpperCase();

  const card: ShareCardData = {
    band: source.band,
    city,
    title,
    when,
    venue,
    month,
    day: String(day.getDate()),
    cta: t('Save the date'),
    url: publicGigShortUrl(options.code),
  };

  const where = [venue, city].filter(Boolean).join(', ');
  const head = source.band && source.band.toLowerCase() !== title.toLowerCase() ? `${title} · ${source.band}` : title;
  const caption = [head, [when, where].filter(Boolean).join(' · '), options.code ? publicGigUrl(options.code) : '']
    .filter(Boolean)
    .join('\n');

  return { card, caption };
}

// ─── The row behind the link ───

export interface PublicGig {
  eventId: string;
  code: string;
  isPublic: boolean;
  title: string | null;
  showVenue: boolean;
}

const COLUMNS = 'event_id, code, is_public, title, show_venue';

interface Row {
  event_id: string;
  code: string;
  is_public: boolean;
  title: string | null;
  show_venue: boolean;
}

const fromRow = (r: Row): PublicGig => ({
  eventId: r.event_id,
  code: r.code,
  isPublic: !!r.is_public,
  title: r.title ?? null,
  showVenue: r.show_venue !== false,
});

/** The table is not there (a database without 226): the card still works, the public page does not. */
const isMissing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /public_gigs.*(does not exist|schema cache)/i.test(e.message ?? ''));

export type PublicGigRead = { state: 'ready'; link: PublicGig | null } | { state: 'unavailable' };

export async function readPublicGig(eventId: string): Promise<PublicGigRead> {
  const { data, error } = await supabase.from('public_gigs').select(COLUMNS).eq('event_id', eventId).maybeSingle();
  if (isMissing(error)) return { state: 'unavailable' };
  if (error) throw error;
  return { state: 'ready', link: data ? fromRow(data as Row) : null };
}

export interface PublicGigPatch {
  isPublic?: boolean;
  title?: string | null;
  showVenue?: boolean;
}

/** Admins only (RLS): creates the gig's link on first use, then changes it. The code is the database's. */
export async function savePublicGig(eventId: string, patch: PublicGigPatch): Promise<PublicGig> {
  const row: Record<string, unknown> = { event_id: eventId };
  if (patch.isPublic !== undefined) row.is_public = patch.isPublic;
  if (patch.title !== undefined) row.title = (patch.title ?? '').trim().slice(0, PUBLIC_TITLE_MAX) || null;
  if (patch.showVenue !== undefined) row.show_venue = patch.showVenue;
  const { data, error } = await supabase.from('public_gigs').upsert(row, { onConflict: 'event_id' }).select(COLUMNS).single();
  if (error) throw error;
  return fromRow(data as Row);
}
