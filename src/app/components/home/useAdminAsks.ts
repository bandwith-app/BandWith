import { useEffect, useState } from 'react';
import { getClientQuestions } from '@/lib/services/quoteSignals';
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

const OPEN = new Set(['sent', 'viewed', 'negotiating']);

/** The quotes whose client asked something nobody answered yet (admins). `refresh`: ask again. */
export function useClientQuestions(bandId: string | null, quotes: readonly { id: string; status?: string | null }[], refresh: unknown): ReadonlySet<string> | undefined {
  const ids = quotes.filter((q) => OPEN.has(String(q.status || '').toLowerCase())).map((q) => q.id).sort();
  return useAsked(bandId, `${ids.join(',')}|${String(refresh)}`, () => getClientQuestions(ids)) ?? undefined;
}

/** Members' song suggestions waiting for an admin. */
export function useSuggestionsToReview(bandId: string | null, refresh: unknown): number {
  return useAsked(bandId, String(refresh), () => countSongSuggestions(bandId!, { status: 'pending' }), SUGGESTIONS_CHANGED) ?? 0;
}
