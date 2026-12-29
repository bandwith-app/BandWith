/**
 * A venue name typed over another doesn't keep the first one's address silently
 * (Directions and "Leave by" would go there). The name and address that came
 * together (a saved gig, a picked suggestion) are the anchor: another name
 * empties the address and city, the same place written a bit differently keeps
 * them (lib/samePlace, as the quote does), and an address the person wrote
 * themselves is left alone.
 */
import { samePlace } from './samePlace';

export interface TypedPlace {
  venue: string;
  address: string;
  city: string;
}

const hasAddress = (p: TypedPlace) => !!(p.address.trim() || p.city.trim());
const sameAs = (name: string, anchor: TypedPlace) => samePlace(name, anchor.venue, `${anchor.address} ${anchor.city}`);

/** What the form holds once the venue field says `name`. */
export function retypeVenue(now: TypedPlace, anchor: TypedPlace, name: string): TypedPlace {
  const untouched = (now.address === anchor.address && now.city === anchor.city) || !hasAddress(now);
  if (!anchor.venue.trim() || !hasAddress(anchor) || !untouched) return { ...now, venue: name };
  const keep = sameAs(name, anchor);
  return { venue: name, address: keep ? anchor.address : '', city: keep ? anchor.city : '' };
}

/** The street (or city) to offer back with one tap, after another name emptied it; null otherwise. */
export function keepOffer(now: TypedPlace, anchor: TypedPlace): string | null {
  if (!now.venue.trim() || hasAddress(now) || !anchor.venue.trim() || !hasAddress(anchor) || sameAs(now.venue, anchor)) return null;
  return anchor.address.split(',')[0].trim() || anchor.city.trim();
}
