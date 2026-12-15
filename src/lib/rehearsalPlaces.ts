/**
 * The band's own rehearsal places, offered as one-tap chips under the place
 * field of a new rehearsal (owner, Dec 15: the old chips "Band HQ",
 * "Studio A" and "Home Studio" were made-up places nobody rehearses at).
 *
 * From the band's rehearsals, latest date first, one chip per place, at most
 * four. Placeholders (TBD and the retired chips, in any app language) never
 * count as a place.
 */
import { LANGUAGES, translate } from '@/lib/i18n';

export interface RehearsalPlace {
  name: string;
  address?: string;
}

/** What is read from an event of the calendar (EventCard's EventData fits). */
export interface PlaceSourceEvent {
  date?: string;
  status?: string;
  eventType?: string;
  location?: string;
  venueName?: string;
  venueAddress?: string;
}

export const REHEARSAL_PLACES_MAX = 4;

const PLACEHOLDERS = ['TBD', 'Band HQ', 'Studio A', 'Home Studio', 'Band Practice Space', 'Studio TBD', 'Location TBD'];

/** TBD and the retired shortcut chips, as saved in any app language. */
export function isPlaceholderPlace(name: string | null | undefined): boolean {
  const v = (name || '').trim().toLowerCase();
  if (!v) return true;
  return PLACEHOLDERS.some(
    (p) => p.toLowerCase() === v || LANGUAGES.some((l) => translate(l.id, p).toLowerCase() === v),
  );
}

const isRehearsal = (e: PlaceSourceEvent) =>
  e.eventType === 'rehearsal' || (e.status || '').toUpperCase() === 'REHEARSAL';

export function recentRehearsalPlaces(
  events: readonly PlaceSourceEvent[] | undefined,
  max = REHEARSAL_PLACES_MAX,
): RehearsalPlace[] {
  const sorted = (events || [])
    .filter(isRehearsal)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const seen = new Set<string>();
  const out: RehearsalPlace[] = [];
  for (const e of sorted) {
    const name = (e.venueName || e.location || '').trim();
    if (isPlaceholderPlace(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const address = (e.venueAddress || '').trim();
    out.push(address && address.toLowerCase() !== key ? { name, address } : { name });
    if (out.length >= max) break;
  }
  return out;
}
