import { useEffect, useRef } from 'react';
import { QUOTE_SENDS_FINISHED, setUnfinishedSendsOwner, unfinishedSends } from '@/lib/unfinishedSends';
import type { FinishedSend } from '@/lib/services/finishQuoteSend';

/**
 * 2.0: a quote whose Send was cut short by the app closing goes out at the next opening (and
 * when the signal is back). `bands`: the ones this account runs, null until they are read.
 */
export function useFinishSends(userId: string | null | undefined, bands: Record<string, string> | null, onFinished: (r: FinishedSend) => void) {
  const say = useRef(onFinished);
  say.current = onFinished;
  const names = useRef(bands);
  names.current = bands;
  const ready = !!userId && !!bands;
  useEffect(() => {
    if (!ready || !userId) return;
    setUnfinishedSendsOwner(userId);
    let alive = true;
    const go = () => {
      if (!unfinishedSends().length || navigator.onLine === false) return;
      void import('@/lib/services/finishQuoteSend')
        .then(({ finishQuoteSends }) => finishQuoteSends(names.current ?? {}))
        .then((all) => {
          if (!alive) return;
          all.forEach((r) => say.current(r));
          if (all.some((r) => r.result === 'sent' || r.result === 'failed')) window.dispatchEvent(new Event(QUOTE_SENDS_FINISHED));
        })
        .catch(() => undefined);
    };
    go();
    window.addEventListener('online', go);
    return () => {
      alive = false;
      window.removeEventListener('online', go);
    };
  }, [ready, userId]);
}
