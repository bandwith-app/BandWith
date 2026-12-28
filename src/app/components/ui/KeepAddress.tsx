import React, { useRef } from 'react';
import { useT } from '@/lib/i18n';
import { keepOffer, retypeVenue, type TypedPlace } from '@/lib/venueRetype';

/** A venue field's memory of the address its name came with (lib/venueRetype). */
export function useVenueRetype(now: TypedPlace) {
  const anchor = useRef<TypedPlace>(now);
  return {
    /** The name and address came together: a picked suggestion, a recent venue, a saved gig. */
    came: (place: TypedPlace) => {
      anchor.current = place;
    },
    retype: (prev: TypedPlace, name: string) => retypeVenue(prev, anchor.current, name),
    offer: keepOffer(now, anchor.current),
    /** "Keep": the old address is this name's now. */
    keep: () => {
      const { address, city } = anchor.current;
      anchor.current = { venue: now.venue, address, city };
      return { address, city };
    },
  };
}

export const KeepAddress: React.FC<{ offer: string | null; onKeep: () => void }> = ({ offer, onKeep }) => {
  const t = useT();
  if (!offer) return null;
  return (
    <button type="button" onClick={onKeep} data-testid="keep-address" className="self-start max-w-full min-h-11 px-4 py-2 rounded-full border border-border bw-label-sm text-foreground text-left [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
      {t('Keep {address}', { address: offer })}
    </button>
  );
};
