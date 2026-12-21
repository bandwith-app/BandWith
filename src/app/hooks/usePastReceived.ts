import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getPayoutReceipts } from '@/lib/services/payouts';

/**
 * What Past events needs to count "Received" by the same rules as the money
 * overview and My money (block 7 review L2):
 * - `depositReceived`: the deposit the band recorded as received (183,
 *   quote_links.deposit_received_amount), by gig, for the gigs the viewer
 *   manages that have a deposit marked and a quote; the overview counts that
 *   amount, not the deposit asked.
 * - `ownConfirmed`: whether the viewer confirmed their own payout, by gig, for
 *   the gigs where it was sent (M1, 221): false = sent, not confirmed, which
 *   My money shows as "NOT CONFIRMED" and never as paid.
 * Nothing known (not loaded, a database before 221, a failed read): empty,
 * and the archive counts as before.
 */
export function usePastReceived(
  depositGigs: { eventId: string; quoteId: string }[],
  sentGigs: string[],
): { depositReceived: Record<string, number>; ownConfirmed: Record<string, boolean> } {
  const [depositReceived, setDepositReceived] = useState<Record<string, number>>({});
  const [ownConfirmed, setOwnConfirmed] = useState<Record<string, boolean>>({});
  const depositKey = depositGigs.map((g) => `${g.eventId}:${g.quoteId}`).sort().join(',');
  const sentKey = [...sentGigs].sort().join(',');

  useEffect(() => {
    if (!depositKey) {
      setDepositReceived({});
      return;
    }
    let alive = true;
    const pairs = depositKey.split(',').map((k) => k.split(':') as [string, string]);
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('quote_links')
          .select('quote_id, deposit_received_amount')
          .in('quote_id', [...new Set(pairs.map(([, q]) => q))]);
        if (!alive || error) return;
        const byQuote = new Map(((data ?? []) as { quote_id: string; deposit_received_amount: number | string | null }[]).map((r) => [r.quote_id, r.deposit_received_amount]));
        const out: Record<string, number> = {};
        for (const [eventId, quoteId] of pairs) {
          const v = Number(byQuote.get(quoteId));
          if (byQuote.get(quoteId) != null && Number.isFinite(v)) out[eventId] = v;
        }
        setDepositReceived(out);
      } catch {
        /* unknown: counted as before */
      }
    })();
    return () => {
      alive = false;
    };
  }, [depositKey]);

  useEffect(() => {
    if (!sentKey) {
      setOwnConfirmed({});
      return;
    }
    let alive = true;
    const ids = sentKey.split(',');
    void getPayoutReceipts(ids).then((res) => {
      if (!alive) return;
      if (!res.supported || res.error) {
        setOwnConfirmed({});
        return;
      }
      // Gigs the viewer does not manage: the receipts read are their own.
      const got = new Set(res.data.map((r) => r.event_id));
      setOwnConfirmed(Object.fromEntries(ids.map((id) => [id, got.has(id)])));
    });
    return () => {
      alive = false;
    };
  }, [sentKey]);

  return { depositReceived, ownConfirmed };
}
