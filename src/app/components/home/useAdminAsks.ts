import { useEffect, useState } from 'react';
import { useAnsweredHere } from '@/app/hooks/useAnsweredHere';
import { listSubPlaces, SUBS_CHANGED, type SubPlaces } from '@/lib/services/deputies';
import { countSongSuggestions, SUGGESTIONS_CHANGED } from '@/lib/services/songSuggestions';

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

/** Which of the gigs somebody can't make have a sub for them, and who was asked (admins). Undefined: not known yet. `gigs`: their ids. */
export function useSubPlaces(bandId: string | null, gigs: string[], refresh: unknown): SubPlaces | undefined {
  const ids = gigs.join();
  return useAsked(bandId && ids ? bandId : null, `${ids}:${String(refresh)}`, () => listSubPlaces(gigs), SUBS_CHANGED) ?? undefined;
}

/** Members' song suggestions waiting for an admin, without those this device has answered (their ask may still be on its way). */
export function useSuggestionsToReview(bandId: string | null, refresh: unknown, userId?: string | null): number {
  const answered = useAnsweredHere(userId, bandId);
  const except = [...answered];
  const known = useAsked(
    bandId,
    `${String(refresh)}:${except.join()}`,
    async () => {
      const waiting = await countSongSuggestions(bandId!, { status: 'pending', except });
      return waiting === null ? null : { waiting, except };
    },
    SUGGESTIONS_CHANGED,
  );
  // Answered since it was counted, and no signal to count again.
  return known ? Math.max(0, known.waiting - except.filter((id) => !known.except.includes(id)).length) : 0;
}
