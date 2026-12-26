/**
 * The band's own recent venues, offered as one-tap chips under a quote's
 * Venue field (owner, Dec 15: the hardcoded "Main Stage" / "Private Venue"
 * chips geocoded their own names and showed a made-up distance).
 *
 * From the band's gigs and quotes, latest date first, deduplicated by name
 * and city, at most five. Placeholders (TBD, the old shortcut chips, in any
 * app language) never count as a venue.
 */
import { supabase } from '@/lib/supabase';
import { LANGUAGES, translate } from '@/lib/i18n';

export interface RecentVenue {
  name: string;
  address?: string;
  city?: string;
  country?: string;
}

export interface VenueRow {
  venue_name?: string | null;
  venue_address?: string | null;
  venue_city?: string | null;
  venue_country?: string | null;
  /** The gig's or quote's date ("YYYY-MM-DD"): the latest comes first. */
  at?: string | null;
}

export const RECENT_VENUES_MAX = 5;

const PLACEHOLDERS = ['TBD', 'Main Stage', 'Private Venue'];

/** TBD and the retired shortcut chips, as saved in any app language. */
export function isPlaceholderVenue(name: string | null | undefined): boolean {
  const v = (name || '').trim().toLowerCase();
  if (!v) return true;
  return PLACEHOLDERS.some(
    p => p.toLowerCase() === v || LANGUAGES.some(l => translate(l.id, p).toLowerCase() === v),
  );
}

const clean = (s: string | null | undefined) => (s || '').trim() || undefined;

export function pickRecentVenues(rows: VenueRow[], max = RECENT_VENUES_MAX): RecentVenue[] {
  const sorted = [...rows].sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const seen = new Map<string, RecentVenue>();
  const out: RecentVenue[] = [];
  for (const r of sorted) {
    const name = clean(r.venue_name);
    if (!name || isPlaceholderVenue(name)) continue;
    const city = clean(r.venue_city);
    const key = `${name.toLowerCase()}|${(city || '').toLowerCase()}`;
    const country = clean(r.venue_country);
    const known = seen.get(key);
    if (known) {
      known.country ??= country;
      continue;
    }
    if (out.length >= max) continue;
    const venue: RecentVenue = { name, address: clean(r.venue_address), city, country };
    seen.set(key, venue);
    out.push(venue);
  }
  return out;
}

/** What the route is asked for: the street when there is one, else the name; then city and country. */
export function venueRouteQuery(v: RecentVenue): string {
  return [v.address || v.name, v.city, v.country].filter(Boolean).join(', ');
}

/**
 * The band HQ as a short place ("Brooklyn, NY") from its saved address
 * ("123 Atlantic Ave, Brooklyn, NY 11201, USA"): the street and the country
 * are dropped, a ZIP or postcode is taken off.
 */
export function hqPlaceLabel(address: string | null | undefined): string {
  const parts = (address || '')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  let rest = parts;
  // The street: a part with a house number, first.
  if (/\d/.test(rest[0]) && rest.length > 1) rest = rest.slice(1);
  // The country, last: a part with no digits after three or more, or after a postcode.
  const last = rest[rest.length - 1];
  const postcodeBefore = rest.slice(0, -1).some(p => /\d/.test(p));
  if (rest.length > 1 && !/\d/.test(last) && (rest.length > 2 || postcodeBefore)) rest = rest.slice(0, -1);
  const label = rest
    .slice(0, 2)
    .map(p => p.replace(/\b\d{4,6}(-\d{4})?\b/g, '').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean)
    .join(', ');
  return label || parts[0];
}

const ROWS = 30;

/** The band's venues from its gigs (not rehearsals) and quotes, newest first. */
export async function getRecentVenues(bandId: string): Promise<RecentVenue[]> {
  if (!bandId || bandId === 'default') return [];
  const cols = 'venue_name, venue_address, venue_city, venue_country, event_date';
  const [gigs, quotes] = await Promise.all([
    supabase
      .from('events')
      .select(cols)
      .eq('band_id', bandId)
      .neq('event_type', 'rehearsal')
      .not('venue_name', 'is', null)
      .order('event_date', { ascending: false })
      .limit(ROWS),
    supabase
      .from('quotes')
      .select(cols)
      .eq('band_id', bandId)
      .not('venue_name', 'is', null)
      .order('event_date', { ascending: false })
      .limit(ROWS),
  ]);
  // No screen asks for a gig's country: 'IT' there is what the table writes on its own, not a place.
  const ownGigs = (gigs.data || []).map((r: VenueRow) => (r.venue_country === 'IT' ? { ...r, venue_country: null } : r));
  const rows: VenueRow[] = [...ownGigs, ...(quotes.data || [])].map(
    (r: VenueRow & { event_date?: string | null }) => ({ ...r, at: r.event_date }),
  );
  return pickRecentVenues(rows);
}
