import { useEffect, useRef } from 'react';

interface Notice {
  id: string;
  type: string;
  created_at: string;
}

/**
 * A notice about a quote came in (the client opened it, wrote, accepted, declined): `readAgain`
 * runs once, so the quote, the list, Home and the Calendar never show what was held before it.
 * Returns the newest one's id, for a page that is already open. The first list read is no news.
 */
export function useQuoteNews(notices: readonly Notice[] | null | undefined, readAgain: () => void): string | null {
  const newest = (notices ?? []).filter((n) => n.type.startsWith('quote_')).reduce<Notice | null>((a, n) => (a && a.created_at >= n.created_at ? a : n), null);
  const known = useRef<string | null>(null);
  const run = useRef(readAgain);
  run.current = readAgain;
  const loaded = !!notices;
  const at = newest?.created_at ?? '';
  useEffect(() => {
    if (!loaded) return;
    const before = known.current;
    if (before === null || at > before) known.current = at;
    if (before !== null && at > before) run.current();
  }, [loaded, at]);
  return newest?.id ?? null;
}
