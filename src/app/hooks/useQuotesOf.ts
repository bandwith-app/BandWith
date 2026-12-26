import { useEffect, useState } from 'react';
import { keptRead } from '@/lib/offline/keptCopy';
import { supabase } from '@/lib/supabase';

export interface QuoteState {
  id: string;
  status: string | null;
  valid_until: string | null;
  converted_to_event_id: string | null;
}

/**
 * How the quotes behind some gigs stand (declined, expired…), read on their own: the gigs are of
 * the bands not on screen, whose quotes the app hasn't loaded. null: not known yet.
 */
export function useQuotesOf(ids: ReadonlyArray<string | null | undefined>): QuoteState[] | null {
  const key = [...new Set(ids.filter((x): x is string => !!x))].sort().join(',');
  const [read, setRead] = useState<{ key: string; rows: QuoteState[] } | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void keptRead(`quotes-of:${key}`, null, async () => {
      const { data, error } = await supabase.from('quotes').select('id, status, valid_until, converted_to_event_id').in('id', key.split(','));
      return { data: (data as QuoteState[] | null) ?? null, error };
    }).then(({ data }) => {
      if (alive && data) setRead({ key, rows: data });
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  if (!key) return NONE;
  return read?.key === key ? read.rows : null;
}
const NONE: QuoteState[] = [];
