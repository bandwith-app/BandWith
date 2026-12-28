/**
 * "Uses this month's client event", said before the send and not after (walk 12-28, G11): to an admin of a band whose
 * plan counts them, while there is room, and only when this gig's client has nothing from the band yet. What counts is
 * the server's rule (217), asked with `bw_send_counts` (347); no answer, no line.
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getLocale, t } from '@/lib/i18n';
import { limitFor, type Entitlements } from '@/lib/plans';
import { firstOfMonthLabel } from '@/lib/planText';
import { usePlan } from '@/lib/usePlan';

/** What is about to go: a saved quote or contract, or a quote not saved yet with its gig, if it has one. */
export interface SendOf {
  quoteId?: string | null;
  contractId?: string | null;
  eventId?: string | null;
}

/** The line, given the plan; null where the plan counts nothing or has no room (the limit sheet speaks then). */
export function clientEventLine(ent: Entitlements | null | undefined, now: Date): string | null {
  if (!ent?.isAdmin) return null;
  const limit = limitFor(ent, 'client_events_month');
  const used = ent.usage.client_events_month ?? 0;
  if (limit === null || used >= limit) return null;
  if (limit - used > 1) return t('Counts as one of this month’s {limit} client events.', { limit });
  const date = firstOfMonthLabel(new Date(now.getFullYear(), now.getMonth() + 1, 1), getLocale());
  return limit === 1
    ? t('Uses this month’s client event. The next one opens on {date}.', { date })
    : t('Uses this month’s last client event. The next ones open on {date}.', { date });
}

export function useClientEventNote(bandId: string | null | undefined, open: boolean, send: SendOf): string | null {
  const ent = usePlan(open ? bandId : null);
  const line = open ? clientEventLine(ent, new Date()) : null;
  const saved = send.quoteId || send.contractId || send.eventId;
  const key = `${send.quoteId ?? ''}:${send.contractId ?? ''}:${send.eventId ?? ''}`;
  const [counts, setCounts] = useState<{ key: string; yes: boolean } | null>(null);
  const asks = !!line && !!saved;
  useEffect(() => {
    if (!asks) return;
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('bw_send_counts', { p_quote_id: send.quoteId ?? null, p_contract_id: send.contractId ?? null, p_event_id: send.eventId ?? null });
        if (alive) setCounts({ key, yes: !error && data === true });
      } catch {
        /* not known: no line */
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for what goes out
  }, [asks, key]);
  // A new quote with no gig: nobody has anything from the band about it yet.
  if (!saved) return line;
  return counts?.key === key && counts.yes ? line : null;
}
