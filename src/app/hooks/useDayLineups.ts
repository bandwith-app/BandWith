import { useEffect, useRef, useState } from 'react';
import { lineupNames } from '@/lib/services/lineupNames';

/**
 * Reads again when `news` goes up: at once while `active`, else when it becomes
 * so (the news came while something else was on screen).
 */
export function useRereadOn(news: number, active: boolean, reread: () => void) {
  const seen = useRef(news);
  const again = useRef(reread);
  again.current = reread;
  useEffect(() => {
    if (!active || news === seen.current) return;
    seen.current = news;
    again.current();
  }, [news, active]);
}

type Lineups = Record<string, { userId: string }[]>;

/** The names of the people on these lineups who are not in the band (subs, former members). */
export function useOutsideNames(active: boolean, lineups: Lineups, members: { user_id?: string | null }[] | null | undefined): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!active || !members) return;
    const inBand = new Set(members.map((m) => m.user_id));
    const missing = [...new Set(Object.values(lineups).flat().map((m) => m.userId))].filter((id) => id && !inBand.has(id) && !asked.current.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => asked.current.add(id));
    void lineupNames(missing).then(
      (found) => {
        // Not found is asked again with the next lineups (a read that failed).
        missing.forEach((id) => !found.has(id) && asked.current.delete(id));
        if (found.size > 0) setNames((n) => new Map([...n, ...found]));
      },
      () => missing.forEach((id) => asked.current.delete(id)),
    );
  }, [active, lineups, members]);
  return names;
}
