import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type GigCurrencyRead = { code: string | null } | 'reading' | 'failed';

/**
 * The currency a gig was saved in (events.currency, readable by members; never its fee), for an
 * invite that carries none (re-audit #4, case 181). `skip`: the invite has its own currency, or
 * there is no gig: nothing is read. Until it is read ('reading') or when it can't be ('failed'),
 * callers show no amount rather than a guessed symbol; back online, it is read again.
 */
export function useGigCurrency(eventId: string | null | undefined, skip: boolean): GigCurrencyRead {
  const [read, setRead] = useState<GigCurrencyRead>('reading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setRead('reading');
    if (!eventId || skip) return;
    let alive = true;
    void (async () => {
      try {
        const { data: row, error } = await supabase.from('events').select('currency').eq('id', eventId).maybeSingle();
        if (!alive) return;
        setRead(error ? 'failed' : { code: (row as { currency?: string | null } | null)?.currency || null });
      } catch {
        if (alive) setRead('failed');
      }
    })();
    return () => {
      alive = false;
    };
  }, [eventId, skip, attempt]);
  useEffect(() => {
    if (read !== 'failed') return;
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [read]);
  return read;
}
