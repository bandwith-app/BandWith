import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { getEventMemberPayouts, getPayoutNotes } from '@/lib/services/payouts';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { sharesLocked } from '@/lib/payouts';
import { owedSince } from '@/lib/moneyOverview';
import { payoutsAwaiting, payoutsDue, PAYOUTS_CHANGED, NOT_GIG_TYPES, type AwaitingPayout, type GigPayouts } from '@/lib/payoutsDue';

/** Gigs read at a time: their ids go in the next questions. */
const PAGE = 200;

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface PayoutsStatus {
  /** Payouts still to send, by gig (see payoutsDue). Null until the first load. */
  due: GigPayouts[] | null;
  /** M1: payouts sent and waiting for the member's "Received" (see payoutsAwaiting). */
  awaiting: AwaitingPayout[];
  /** The last load failed; with `due` still null, what is owed is unknown. */
  failed?: boolean;
}

const NOTHING: PayoutsStatus = { due: [], awaiting: [] };

/**
 * Payouts of a band's past gigs: the ones due (see payoutsDue) and, since M1
 * (migration 221), the ones sent and not confirmed yet. Admins get every
 * musician; members only their own fee (the money RPC returns only their
 * row). Admins also learn which gigs are locked because the client has not
 * paid in full; that is never asked for a member.
 *
 * When a query fails the previous result stays: a failed fee lookup never
 * turns into "nothing owed" or €0. `due` is null until the first load.
 */
export function usePayoutsStatus(
  bandId: string | null | undefined,
  viewerId: string | null | undefined,
  isAdmin: boolean,
): PayoutsStatus {
  const [result, setResult] = useState<PayoutsStatus>({ due: null, awaiting: [] });

  const load = useCallback(async (isCancelled: () => boolean) => {
    if (!bandId || !viewerId) {
      setResult(NOTHING);
      return;
    }
    const now = new Date();
    const fail = () => setResult((prev) => ({ ...prev, failed: true }));
    // F2: what is owed is never cut by a year: as far back as the money page and My money look.
    const read = async (from: number) => {
      const { data, error } = await supabase
        .from('events')
        .select('id, band_id, title, event_type, status, event_date, start_time, end_time, currency')
        .eq('band_id', bandId)
        // Gigs are saved with their kind (club, wedding…), not 'gig'.
        .or(`event_type.is.null,event_type.not.in.(${NOT_GIG_TYPES.join(',')})`)
        .gte('event_date', owedSince(now.getFullYear()))
        .lte('event_date', ymd(now))
        .order('event_date', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1);
      const ids = (data || []).map((g: { id: string }) => g.id);
      if (error || ids.length === 0) return { gigs: data || [], members: [], money: null, error };
      const [members, money] = await Promise.all([
        supabase.from('event_members').select('event_id, user_id, status').in('event_id', ids),
        getEventMemberPayouts(ids),
      ]);
      return { gigs: data || [], members: members.data || [], money, error: members.error || money.error };
    };
    const pages: Awaited<ReturnType<typeof read>>[] = [];
    do {
      const page = await read(pages.length * PAGE);
      if (isCancelled()) return;
      if (page.error) return fail();
      pages.push(page);
    } while (pages[pages.length - 1].gigs.length === PAGE);
    const money = { data: pages.flatMap((p) => p.money?.data ?? []), receiptsSupported: pages.some((p) => p.money?.receiptsSupported) };
    if (pages[0].gigs.length === 0) {
      setResult(NOTHING);
      return;
    }
    const input = { gigs: pages.flatMap((p) => p.gigs), members: pages.flatMap((p) => p.members), money: money.data, now, viewerId, isAdmin };
    const due = payoutsDue(input);
    // Admins: which of the gigs with payouts due wait for the client's money.
    // A failed lookup leaves them unlocked here; the server still refuses.
    let locked: Set<string> | undefined;
    if (isAdmin && money.receiptsSupported && due.length > 0) {
      const priv = await getEventPrivate(due.map((g) => g.eventId));
      if (isCancelled()) return;
      if (!priv.error) {
        locked = new Set(
          priv.data
            .filter((r) => sharesLocked({ bandGig: true, fee: r.private.fee as number | string | null, paymentStatus: r.private.payment_status as string | null }))
            .map((r) => r.event_id),
        );
      }
    }
    const awaiting = payoutsAwaiting(input);
    // Admins: who said "I haven't received this" (254). Unread, the payouts still say "not confirmed".
    if (isAdmin && awaiting.length > 0) {
      const notes = await getPayoutNotes([...new Set(awaiting.map((a) => a.eventId))]);
      if (isCancelled()) return;
      for (const a of awaiting) {
        const flaggedAt = notes.data.find((n) => n.eventId === a.eventId && n.userId === a.userId)?.flaggedAt;
        if (flaggedAt) a.flaggedAt = flaggedAt;
      }
    }
    setResult({ due: locked ? payoutsDue({ ...input, locked }) : due, awaiting });
  }, [bandId, viewerId, isAdmin]);

  useEffect(() => {
    let cancelled = false;
    const isCancelled = () => cancelled;
    setResult({ due: null, awaiting: [] });
    void load(isCancelled);
    // Paid from the gig screen, or back to the app: load again.
    const reload = () => void load(isCancelled);
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    window.addEventListener(PAYOUTS_CHANGED, reload);
    window.addEventListener('online', reload);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.removeEventListener(PAYOUTS_CHANGED, reload);
      window.removeEventListener('online', reload);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  return result;
}

/** The payouts still due (see usePayoutsStatus). Null until the first load. */
export function usePayoutsDue(
  bandId: string | null | undefined,
  viewerId: string | null | undefined,
  isAdmin: boolean,
): GigPayouts[] | null {
  return usePayoutsStatus(bandId, viewerId, isAdmin).due;
}
