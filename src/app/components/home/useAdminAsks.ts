import { useEffect, useState } from 'react';
import { getClientAsks, type ClientAsks } from '@/lib/services/quoteSignals';
import { listCoveredPlaces } from '@/lib/services/deputies';
import { countSongSuggestions, SUGGESTIONS_CHANGED } from '@/lib/services/songSuggestions';
import { QUOTE_SENDS_FINISHED } from '@/lib/unfinishedSends';

/** Asks again when `key` changes and when the app comes back in front. A failed read keeps what was known. */
function useAsked<T>(owner: string | null, key: string, ask: () => Promise<T | null>, onEvent?: string): T | null {
  const [state, setState] = useState<{ owner: string; value: T } | null>(null);
  useEffect(() => {
    if (!owner) return;
    let alive = true;
    let turn = 0;
    const read = () => {
      if (document.hidden) return;
      const mine = ++turn;
      void ask().then((value) => {
        if (alive && mine === turn && value !== null) setState({ owner, value });
      });
    };
    read();
    const on = ['focus', 'online', ...(onEvent ? [onEvent] : [])];
    on.forEach((e) => window.addEventListener(e, read));
    return () => {
      alive = false;
      on.forEach((e) => window.removeEventListener(e, read));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says when what is asked changes
  }, [owner, key, onEvent]);
  return owner && state?.owner === owner ? state.value : null;
}

/** The quotes whose client asked something nobody answered yet, or doesn't have what was changed (admins). `refresh`: ask again. */
export function useClientAsks(bandId: string | null, refresh: unknown): ClientAsks | undefined {
  return useAsked(bandId, String(refresh), () => getClientAsks(bandId!), QUOTE_SENDS_FINISHED) ?? undefined;
}

/** Which of the gigs somebody can't make have a sub for them (admins). Undefined: not known yet. `gigs`: their ids. */
export function useCoveredPlaces(bandId: string | null, gigs: string[], refresh: unknown): ReadonlySet<string> | undefined {
  const ids = gigs.join();
  return useAsked(bandId && ids ? bandId : null, `${ids}:${String(refresh)}`, () => listCoveredPlaces(gigs)) ?? undefined;
}

/** Members' song suggestions waiting for an admin. */
export function useSuggestionsToReview(bandId: string | null, refresh: unknown): number {
  return useAsked(bandId, String(refresh), () => countSongSuggestions(bandId!, { status: 'pending' }), SUGGESTIONS_CHANGED) ?? 0;
}
