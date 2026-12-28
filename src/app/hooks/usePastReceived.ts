import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getPayoutReceipts } from '@/lib/services/payouts';
import { getMoneyOverviewRows } from '@/lib/services/moneyOverview';
import { receivedInYear } from '@/lib/moneyOverview';
import { previousOtherReceived } from '@/lib/quoteBalance';
import type { ClientBalance } from '@/quote/types';
import { useOptionalAuth } from '@/lib/AuthContext';

/** The payments as the gigs show them: another one means the money received is read again. */
export const paymentsKey = (
  gigs: { eventId?: string; paymentStatus?: string; depositPaid?: boolean; depositAmount?: number; price?: string; cancelled?: boolean; paidAmount?: number | null; paidLaterAmount?: number | null; keptAmount?: number | null }[],
): string => gigs.map((g) => [g.eventId, g.paymentStatus, g.depositPaid, g.depositAmount, g.price, g.cancelled, g.paidAmount, g.paidLaterAmount, g.keptAmount].join(':')).sort().join(',');

/**
 * What Past events needs to count "Received" by the same rules as the money
 * overview and My money (block 7 review L2):
 * - `depositReceived`: the deposit the band recorded as received (183,
 *   quote_links.deposit_received_amount), by gig, for the gigs the viewer
 *   manages that have a quote; the overview counts that
 *   amount, not the deposit asked.
 * - `otherReceived`: what they paid besides it, typed when the balance was asked (written only on it).
 * - `ownConfirmed`: whether the viewer confirmed their own payout, by gig, for
 *   the gigs where it was sent (M1, 221): false = sent, not confirmed, which
 *   My money shows as "NOT RECEIVED YET" and never as paid.
 * - `ownClosed`: of those, the ones an admin closed without the viewer's
 *   "Received": neither received nor still to receive.
 * - `clientReceived`: what the clients paid in the year, by band the viewer
 *   manages, on the day it came in (upcoming and cancelled gigs too): the same
 *   rows and rule as Analytics' "Money in" and the income export.
 * Nothing known (not loaded, a database before 221, a failed read, no
 * signed-in user): empty, and the archive counts as before.
 */
export function usePastReceived(
  depositGigs: { eventId: string; quoteId: string }[],
  sentGigs: string[],
  managedBands: { id: string; currency?: string | null }[] = [],
  year = '',
  payments = '',
): { depositReceived: Record<string, number>; otherReceived: Record<string, number>; ownConfirmed: Record<string, boolean>; ownClosed: Record<string, boolean>; clientReceived: Record<string, Record<string, number>> } {
  const [clientReceived, setClientReceived] = useState<Record<string, Record<string, number>>>({});
  const bandsKey = managedBands.map((b) => `${b.id}:${b.currency ?? ''}`).sort().join(',');
  const [depositReceived, setDepositReceived] = useState<Record<string, number>>({});
  const [otherReceived, setOtherReceived] = useState<Record<string, number>>({});
  const [ownConfirmed, setOwnConfirmed] = useState<Record<string, boolean>>({});
  const [ownClosed, setOwnClosed] = useState<Record<string, boolean>>({});
  const depositKey = depositGigs.map((g) => `${g.eventId}:${g.quoteId}`).sort().join(',');
  const sentKey = [...sentGigs].sort().join(',');
  const userId = useOptionalAuth()?.user?.id ?? null;

  useEffect(() => {
    if (!depositKey) {
      setDepositReceived({});
      setOtherReceived({});
      return;
    }
    let alive = true;
    const pairs = depositKey.split(',').map((k) => k.split(':') as [string, string]);
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('quote_links')
          .select('quote_id, deposit_received_amount, balance_sent')
          .in('quote_id', [...new Set(pairs.map(([, q]) => q))]);
        if (!alive || error) return;
        const rows = (data ?? []) as { quote_id: string; deposit_received_amount: number | string | null; balance_sent?: ClientBalance | null }[];
        const byQuote = new Map(rows.map((r) => [r.quote_id, r.deposit_received_amount]));
        const others = new Map(rows.map((r) => [r.quote_id, previousOtherReceived(r.balance_sent)]));
        setOtherReceived(Object.fromEntries(pairs.flatMap(([eventId, quoteId]) => (others.get(quoteId) ? [[eventId, others.get(quoteId)!]] : []))));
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
    if (!sentKey || !userId) {
      setOwnConfirmed({});
      setOwnClosed({});
      return;
    }
    let alive = true;
    const ids = sentKey.split(',');
    void getPayoutReceipts(ids).then((res) => {
      if (!alive) return;
      if (!res.supported || res.error) {
        setOwnConfirmed({});
        setOwnClosed({});
        return;
      }
      // Review L8: on a gig the viewer manages the read returns every member's receipt; only theirs counts.
      const mine = res.data.filter((r) => r.user_id === userId);
      const got = new Set(mine.map((r) => r.event_id));
      setOwnClosed(Object.fromEntries(mine.filter((r) => r.by_admin).map((r) => [r.event_id, true])));
      setOwnConfirmed(Object.fromEntries(ids.map((id) => [id, got.has(id)])));
    });
    return () => {
      alive = false;
    };
  }, [sentKey, userId]);

  useEffect(() => {
    if (!bandsKey || !/^\d{4}$/.test(year)) {
      setClientReceived({});
      return;
    }
    let alive = true;
    const pairs = bandsKey.split(',').map((k) => k.split(':') as [string, string]);
    void Promise.all(
      pairs.map(async ([id, currency]) => {
        const res = await getMoneyOverviewRows(id, `${year}-01-01`, `${year}-12-31`);
        return res.data ? ([id, receivedInYear(res.data, year, currency)] as const) : null;
      }),
    ).then((read) => {
      if (alive) setClientReceived(Object.fromEntries(read.filter((r) => r !== null)));
    });
    return () => {
      alive = false;
    };
    // `payments`: one recorded (or taken back) while the list stays open under the gig.
  }, [bandsKey, year, payments]);

  return { depositReceived, otherReceived, ownConfirmed, ownClosed, clientReceived };
}
