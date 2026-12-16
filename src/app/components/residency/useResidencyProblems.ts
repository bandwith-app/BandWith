import { useEffect, useMemo, useState } from 'react';
import { residencyProblemNights } from '@/lib/services/residency';

/** Upcoming residency nights with someone out and no deputy yet (event ids). */
export function useResidencyProblems(events: { eventId?: string; seriesId?: string }[]): Set<string> {
  const ids = useMemo(
    () => [...new Set(events.filter((e) => e.seriesId && e.eventId).map((e) => e.eventId as string))].sort(),
    [events],
  );
  const key = ids.join(',');
  const [problems, setProblems] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!key) {
      setProblems((p) => (p.size ? new Set() : p));
      return;
    }
    let live = true;
    residencyProblemNights(key.split(','))
      .then((s) => live && setProblems(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [key]);
  return problems;
}
