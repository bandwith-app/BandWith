import { useCallback, useEffect, useRef, useState } from 'react';
import { useReload } from './useReload';
import { useWhenSent } from '@/lib/offline/useWhenSent';
import { supabase } from '@/lib/supabase';
import { initialsOf, type ResolvedMember } from './parts';
import { personName } from '@/lib/personName';
import { lineupNames } from '@/lib/services/lineupNames';
import { closeUnconfirmedPayout, confirmPayoutReceived, getEventMemberPayouts, isPayoutFlaggedMissing, isSharesLocked, isTooEarlyToClose, payEventMembers, payMember, setMemberPayout, undoOutcome, undoPayoutReceived, type PayoutStamp } from '@/lib/services/payouts';
import { showAppToast } from '@/lib/appToast';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import type { PayoutDetails } from '@/lib/payouts';
import { useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { keepCopy, readCopy, readUnanswered } from '@/lib/offline/keptCopy';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { getCacheKey, getOfflineItem } from '@/lib/offline/storage';
import { lastSyncedAt } from '@/lib/lastSynced';

interface BandLike {
  id?: string;
  members?: any[];
}

interface Options {
  eventId?: string;
  bandId?: string;
  createdBy?: string;
  currentUserId?: string;
  /** Skip loading (personal gigs, quotes). */
  disabled?: boolean;
  bands?: BandLike[] | null;
  selectedBand?: BandLike | null;
}

/**
 * The event's lineup from event_members, names resolved against the band
 * roster (then profiles). Declined members are kept so the lineup can show
 * them. Per-member payout status (paid_at, migration 057) degrades to
 * `paidSupported = false` when the column is missing. How and when each
 * one was paid (207) comes with the fee; `payoutDetailsSupported` is false
 * on a database that does not record them yet.
 *
 * M1 (221): marking paid means "sent"; the payout closes when the member
 * confirms (`receivedAt`, `confirmReceived`), or when an admin closes it
 * after 30 days with no answer (`closeUnconfirmed`, `closedByAdmin`).
 * `receiptsSupported` is false on a database before 221, where paid stays
 * closed as it was.
 */
const paidFields = (r: PayoutStamp) => ({ paidAt: r.paid_at, paidMethod: r.paid_method, paidOn: r.paid_on, paidNote: r.paid_note });

type Shown = {
  rows: ResolvedMember[] | null;
  lineupOld: boolean;
  payoutsOld: boolean;
  /** The rows are the copy kept on this device, from then (no signal): to read, never to pay from. */
  savedAt?: number;
};
const NOTHING_SHOWN: Shown = { rows: null, lineupOld: false, payoutsOld: false };

export function useEventMembers({
  eventId,
  bandId,
  createdBy,
  currentUserId,
  disabled,
  bands,
  selectedBand,
}: Options) {
  const t = useT();
  /**
   * The rows on screen, with what is known about them. In one value on purpose: only new rows
   * can say "current" again, so nothing pays from old ones however many reads there are.
   */
  const [shown, setShown] = useState<Shown>(NOTHING_SHOWN);
  const members = shown.rows;
  /** What was just saved from here, on the rows as they are. */
  const setMembers = useCallback(
    (change: (rows: ResolvedMember[] | null) => ResolvedMember[] | null) => setShown((v) => ({ ...v, rows: change(v.rows) })),
    [],
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paidSupported, setPaidSupported] = useState(false);
  const [payoutDetailsSupported, setPayoutDetailsSupported] = useState(false);
  const [receiptsSupported, setReceiptsSupported] = useState(false);
  const receiptsRef = useRef(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [settingPaid, setSettingPaid] = useState<string | null>(null);
  const [markError, setMarkError] = useState<string | null>(null);
  // Bumped to reload the lineup (someone changed it while it's open).
  const { key: reloadKey, reload, ended } = useReload();
  const shownForRef = useRef<string | undefined>(undefined);
  // Sent from the queue (the gig made with no signal, an answer, a lineup): the server has it only now.
  useWhenSent(disabled ? null : eventId, reload);
  /** The lineup on screen is an old one: reading it again failed, and no read has landed since. */
  const stale = shown.lineupOld;
  /** How many times in a row the fees failed to load: only when to try again, never whether to pay. */
  const [moneyFailed, setMoneyFailed] = useState(0);
  // Again once the device is back online and, online already, after a short wait (as the lineup below).
  useEffect(() => {
    if (!moneyFailed) return;
    const again = () => void reload();
    window.addEventListener('online', again);
    const timer = navigator.onLine ? window.setTimeout(again, Math.min(30_000, 3_000 * 2 ** (moneyFailed - 1))) : undefined;
    return () => {
      window.removeEventListener('online', again);
      window.clearTimeout(timer);
    };
  }, [moneyFailed, reload]);
  /**
   * Who was paid may have changed since: nothing is paid, confirmed or undone from these rows
   * until they are read again. A ref too: a question asked before the read failed is answered after.
   */
  const old = shown.lineupOld || shown.payoutsOld;
  const oldRef = useRef(old);
  oldRef.current = old;

  // Paid, received or closed from here: the copy says it too, once the server has.
  useCopyAsShown(`lineup:${eventId}`, bandId, members, {
    fresh: () => !!eventId && shownForRef.current === eventId && !oldRef.current,
    hold: settingPaid !== null,
  });

  /** Counts the payments and receipts sent from here: a read begun before one of them says how things were. */
  const writes = useRef(0);

  // The lineup failed to load (sim gate 12-18: "TypeError: Failed to fetch" stayed until a refresh):
  // it loads again when the connection comes back, and, online already, after a short wait
  // (3 s, then longer, up to 30 s).
  const retries = useRef(0);
  useEffect(() => {
    if (!error) return;
    const again = () => void reload();
    window.addEventListener('online', again);
    const timer =
      typeof navigator === 'undefined' || navigator.onLine ? window.setTimeout(again, Math.min(30_000, 3_000 * 2 ** retries.current++)) : undefined;
    return () => {
      window.removeEventListener('online', again);
      if (timer !== undefined) window.clearTimeout(timer);
    };
    // Each new failure (a load clears the error first) waits again, a little longer.
  }, [error, reload]);

  useEffect(() => {
    if (!eventId || disabled) {
      setShown(NOTHING_SHOWN);
      shownForRef.current = undefined;
      setError(null);
      setMoneyFailed(0);
      ended(false);
      return;
    }
    let cancelled = false;
    let read = false;
    let again = false;
    const writesBefore = writes.current;
    // Never the raw error ("TypeError: Failed to fetch"): what happened and what happens next.
    const failedText = () =>
      !getIsNetworkOnline()
        ? t("You're offline. The lineup loads when you're back online.")
        : t("Couldn't load the lineup. Trying again in a moment.");
    // Names and instruments from the band roster.
    const targetBand = bands?.find((b) => b.id === bandId) || selectedBand;
    const roster = new Map<string, { name: string; instrument?: string; isAdmin: boolean; defaultFee: number }>();
    targetBand?.members?.forEach((bm: any) => {
      if (!bm.user_id) return;
      roster.set(bm.user_id, {
        name: personName(bm.profile, ''),
        instrument: bm.instrument || undefined,
        isAdmin: bm.role === 'admin',
        defaultFee: Number(bm.default_fee || 0),
      });
    });
    const whoIs = (userId: string, given: string | undefined, rawRole: unknown, answer: unknown) => {
      const info = roster.get(userId);
      const name = info?.name || given || (userId === currentUserId ? t('You') : t('Unknown musician'));
      const own = typeof rawRole === 'string' ? rawRole.trim() : '';
      const instrument = (own && !['admin', 'member'].includes(own.toLowerCase()) ? own : '') || info?.instrument || 'Musician';
      const leader = !!info?.isAdmin || (!!createdBy && userId === createdBy);
      return {
        userId,
        name,
        initials: initialsOf(name),
        role: leader ? `${instrument} · Band leader` : instrument,
        status: (['confirmed', 'pending', 'declined', 'maybe'].includes(String(answer)) ? answer : 'pending') as ResolvedMember['status'],
      };
    };
    /**
     * This page never opened here with a signal: who is on the gig and what they answered, as the list of the band's
     * dates kept them (AuthenticatedApp). A fee it doesn't have is not known, never "$0".
     */
    const listed = async (): Promise<{ value: ResolvedMember[]; savedAt?: number } | null> => {
      const all = currentUserId
        ? await getOfflineItem<Record<string, { userId: string; name?: string; fee?: number; status?: string }[]>>(getCacheKey(currentUserId, 'global', 'event_members_map')).catch(() => null)
        : null;
      const rows = all?.[eventId]?.filter((m) => m?.userId);
      if (!rows?.length) return null;
      return {
        value: rows.map((m) => ({
          // 'Member': the name wasn't known there either.
          ...whoIs(m.userId, m.name === 'Member' ? undefined : m.name, null, m.status),
          fee: Number(m.fee) || 0,
          feeUnknown: true,
          ...(m.fee == null ? { feeNotRead: true } : {}),
        })),
        savedAt: lastSyncedAt() ?? undefined,
      };
    };
    const load = async () => {
      // A live reload of the same event keeps the lineup on screen.
      if (shownForRef.current !== eventId) setLoading(true);
      setError(null);
      // fee, paid_at and how / when come from bw_event_member_payouts (207;
      // bw_event_member_money, 071, before it): all rows for admins, only the
      // viewer's own row for members.
      const withPaid = true;
      const res = await supabase
        .from('event_members')
        .select('user_id, status, role')
        .eq('event_id', eventId);
      if (cancelled) return;
      if (res.error) {
        // Read again and failed: the lineup of this event stays on screen. Never read since the app
        // opened, and no signal: the one kept on this device, with the time it was read.
        const keep = shownForRef.current === eventId;
        const kept = !keep && readUnanswered(res.error) ? ((await readCopy<ResolvedMember[]>(`lineup:${eventId}`, bandId)) ?? (await listed())) : null;
        if (cancelled) return;
        setError(kept && !kept.savedAt ? t('Couldn’t update. This is a saved copy.') : failedText());
        setShown((v) =>
          kept ? { rows: kept.value, lineupOld: true, payoutsOld: true, savedAt: kept.savedAt } : { ...v, rows: keep ? v.rows : null, lineupOld: true, savedAt: keep ? v.savedAt : undefined });
        setLoading(false);
        return;
      }
      const money = await getEventMemberPayouts([eventId]);
      if (cancelled) return;
      // 05 #5: no fees loaded is not "every fee is 0": the edit sheets stay
      // off until the real fees are in (reloaded when the connection is back).
      const feesUnknown = !!money.error;
      if (feesUnknown) {
        // Said at once, the names can take a while.
        setMoneyFailed((n) => n + 1);
        setShown((v) => ({ ...v, payoutsOld: true }));
      }
      const moneyOf = new Map(money.data.map((m) => [m.user_id, m]));
      const rows = (res.data || []).map((r: any) => {
        const m = moneyOf.get(r.user_id);
        return { ...r, fee: m?.fee, paid_at: m?.paid_at ?? null, paid_method: m?.paid_method ?? null, paid_on: m?.paid_on ?? null, paid_note: m?.paid_note ?? null, received_at: m?.received_at ?? null, closed_by_admin: !!m?.closed_by_admin, hasMoney: !!m };
      }) as any[];

      // Anyone not on the roster (left the band, external): look up their profile.
      const missing = rows.map((r) => r.user_id).filter((id) => id && !roster.get(id)?.name);
      // Names only (231: their profile is closed to the band once they left).
      const profileNames = missing.length > 0 ? await lineupNames(missing) : new Map<string, string>();
      if (cancelled) return;
      if (writes.current !== writesBefore) {
        // Paid or confirmed meanwhile: these answers may be from before it, and must not undo it on screen.
        again = true;
        void reload();
        return;
      }

      const resolved: ResolvedMember[] = rows.map((em) => {
        const info = roster.get(em.user_id);
        const who = whoIs(em.user_id, profileNames.get(em.user_id), em.role, em.status);
        return {
          ...who,
          fee: em.fee != null ? Number(em.fee) : em.hasMoney ? info?.defaultFee || 0 : 0,
          paidAt: withPaid ? em.paid_at ?? null : undefined,
          paidMethod: em.paid_method,
          paidOn: em.paid_on,
          paidNote: em.paid_note,
          // Before 221 there are no receipts: left out, paid reads as closed.
          ...(money.receiptsSupported ? { receivedAt: em.paid_at ? em.received_at : null } : {}),
          ...(em.paid_at && em.received_at && em.closed_by_admin ? { closedByAdmin: true } : {}),
          ...(feesUnknown ? { feeUnknown: true, feeNotRead: true } : {}),
          // L7 (review of #736): said no because they left the band (292), not "declined".
          ...(who.status === 'declined' && !info && roster.size > 0 ? { leftBand: true } : {}),
        };
      });

      setPaidSupported(withPaid);
      // Only the fees failed: what this event's rows already said of them stays readable (never "$0").
      const keepMoney = feesUnknown && shownForRef.current === eventId;
      if (!keepMoney) {
        setPayoutDetailsSupported(money.detailsSupported);
        setReceiptsSupported(!!money.receiptsSupported);
        receiptsRef.current = !!money.receiptsSupported;
      }
      setShown((v) => {
        const was = new Map(keepMoney ? v.rows?.map((m) => [m.userId, m]) : []);
        const rows = resolved.map((m) => {
          const before = was.get(m.userId);
          return before ? { ...before, name: m.name, initials: m.initials, role: m.role, status: m.status, leftBand: m.leftBand, feeUnknown: true } : m;
        });
        return { rows, lineupOld: false, payoutsOld: feesUnknown };
      });
      if (!feesUnknown) {
        setMoneyFailed(0);
        void keepCopy(`lineup:${eventId}`, bandId, resolved);
      }
      retries.current = 0;
      read = true;
      shownForRef.current = eventId;
      setLoading(false);
    };
    void load()
      .catch(() => {
        if (cancelled) return;
        setError(failedText());
        setShown((v) => ({ ...v, lineupOld: true }));
        setLoading(false);
      })
      // Read again meanwhile: the later one ends it.
      .then(() => {
        if (!cancelled && !again) ended(read);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, bandId, createdBy, currentUserId, disabled, bands, selectedBand, t, reloadKey, reload, ended]);

  // 221: a payout just sent waits for the member's "Received"; the payer's
  // own share is closed at once (nobody confirms to themselves).
  const sentFields = useCallback(
    (r: PayoutStamp) => ({
      ...paidFields(r),
      ...(receiptsRef.current ? { receivedAt: r.paid_at && r.user_id === currentUserId ? r.paid_at : null, closedByAdmin: false } : {}),
    }),
    [currentUserId],
  );
  const refusal = useCallback(
    (err: Error) => (isSharesLocked(err) ? t('The client has not paid this gig in full yet. The shares unlock when they have.') : userMessage(err, t('Could not save the changes.'))),
    [t],
  );

  /** Admins: everyone owed (confirmed, a fee above 0, unpaid: 186) paid, with how and when (207). */
  const markAllPaid = useCallback(async (details?: PayoutDetails | null): Promise<boolean> => {
    if (!eventId || !paidSupported || markingPaid || oldRef.current) return false;
    setMarkingPaid(true);
    setMarkError(null);
    writes.current++;
    const { data, error: upErr } = await payEventMembers(eventId, details);
    writes.current++;
    setMarkingPaid(false);
    if (upErr) {
      setMarkError(refusal(upErr));
      return false;
    }
    const stamped = new Map(data.map((r) => [r.user_id, r]));
    setMembers((prev) => prev?.map((m) => (m.userId && stamped.has(m.userId) ? { ...m, ...sentFields(stamped.get(m.userId)!) } : m)) ?? prev);
    // Home's "Payouts due" reloads.
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    return true;
  }, [eventId, paidSupported, markingPaid, refusal, sentFields]);

  /**
   * Admins: mark one musician paid (how, when, a note: 207) or not paid.
   * Marking a paid musician again corrects the details. Resolves to whether
   * it was saved.
   */
  const setPaid = useCallback(
    async (userId: string, paid: boolean, details?: PayoutDetails | null): Promise<boolean> => {
      if (!eventId || !paidSupported || settingPaid || oldRef.current) return false;
      setSettingPaid(userId);
      setMarkError(null);
      // Shown at once; put back if the server says no.
      const before = members?.find((m) => m.userId === userId);
      const receipts = receiptsRef.current;
      const was = {
        paidAt: before?.paidAt ?? null,
        paidMethod: before?.paidMethod ?? null,
        paidOn: before?.paidOn ?? null,
        paidNote: before?.paidNote ?? null,
        ...(receipts ? { receivedAt: before?.receivedAt ?? null } : {}),
      };
      // Correcting a payout already sent keeps its confirmation; a new one waits for it.
      const received = receipts
        ? {
            receivedAt: paid ? (was.paidAt ? was.receivedAt ?? null : userId === currentUserId ? new Date().toISOString() : null) : null,
            // Unmarked, or sent anew: whoever closed the old one closed that one.
            ...(paid && was.paidAt ? {} : { closedByAdmin: false }),
          }
        : {};
      const optimistic = paid
        ? { paidAt: was.paidAt || new Date().toISOString(), paidMethod: details?.method ?? null, paidOn: details?.paidOn ?? null, paidNote: details?.note ?? null, ...received }
        : { paidAt: null, paidMethod: null, paidOn: null, paidNote: null, ...received };
      setMembers((prev) => prev?.map((m) => (m.userId === userId ? { ...m, ...optimistic } : m)) ?? prev);
      // Paying goes through 221's function (locked until the client has paid in full); unmarking is 207's.
      writes.current++;
      const { data, error: upErr } = paid ? await payMember(eventId, userId, details) : await setMemberPayout(eventId, userId, false);
      writes.current++;
      setSettingPaid(null);
      if (upErr) {
        setMembers((prev) => prev?.map((m) => (m.userId === userId ? { ...m, ...was } : m)) ?? prev);
        setMarkError(refusal(upErr));
        return false;
      }
      if (data) setMembers((prev) => prev?.map((m) => (m.userId === data.user_id ? { ...m, ...paidFields(data), ...(data.paid_at ? {} : received) } : m)) ?? prev);
      window.dispatchEvent(new Event(PAYOUTS_CHANGED));
      return true;
    },
    [eventId, paidSupported, settingPaid, members, currentUserId, refusal],
  );

  /** The viewer: "Received" for their own payout of this gig (221). Resolves to whether it was saved. */
  const [confirming, setConfirming] = useState(false);
  const confirmReceived = useCallback(async (): Promise<boolean> => {
    if (!eventId || !currentUserId || confirming || oldRef.current) return false;
    setConfirming(true);
    setMarkError(null);
    writes.current++;
    const { data, error: upErr } = await confirmPayoutReceived(eventId);
    writes.current++;
    setConfirming(false);
    if (upErr) {
      setMarkError(t('Could not save. Check your connection and try again.'));
      return false;
    }
    const at = data?.received_at || new Date().toISOString();
    setMembers((prev) => prev?.map((m) => (m.userId === currentUserId ? { ...m, receivedAt: at } : m)) ?? prev);
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    // 12-20 #176: a tap by mistake is undone from the toast (281: the member's own, right after).
    const undo = async (retry = false): Promise<void> => {
      const undone = await undoPayoutReceived(eventId);
      // Review 12-21: refused by the server → an admin; not reached (offline) → Try again.
      const outcome = undoOutcome(undone.error, retry);
      if (outcome === 'refused') {
        showAppToast(t('Couldn’t undo. Ask an admin of the band to fix it.'), 'error');
        return;
      }
      if (outcome === 'retry') {
        showAppToast(t('Couldn’t undo. Try again.'), 'error', { label: t('Try again'), onClick: () => undo(true) });
        return;
      }
      setMembers((prev) => prev?.map((m) => (m.userId === currentUserId ? { ...m, receivedAt: null } : m)) ?? prev);
      window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    };
    showAppToast(t('Marked as received'), 'success', { label: t('Undo'), onClick: () => undo() });
    return true;
  }, [eventId, currentUserId, confirming, t]);

  /**
   * Admins: close a payout sent 30 days ago or more that the musician never
   * confirmed (221). It counts as paid, marked as closed by an admin.
   * Resolves to whether it was saved.
   */
  const [closing, setClosing] = useState<string | null>(null);
  const closeUnconfirmed = useCallback(
    async (userId: string): Promise<boolean> => {
      if (!eventId || !receiptsRef.current || closing || oldRef.current) return false;
      setClosing(userId);
      setMarkError(null);
      writes.current++;
      const { data, error: upErr } = await closeUnconfirmedPayout(eventId, userId);
      writes.current++;
      setClosing(null);
      if (upErr || !data) {
        setMarkError(
          upErr && isTooEarlyToClose(upErr)
            ? t('A payout can be closed 30 days after it was sent.')
            : upErr && isPayoutFlaggedMissing(upErr)
              ? t('The musician says this payout hasn’t arrived. Send it again before you close it.')
              : t('Could not save. Check your connection and try again.'),
        );
        return false;
      }
      // The musician may have confirmed in the meantime: then it is theirs.
      setMembers((prev) => prev?.map((m) => (m.userId === userId ? { ...m, receivedAt: data.received_at, closedByAdmin: data.by_admin } : m)) ?? prev);
      window.dispatchEvent(new Event(PAYOUTS_CHANGED));
      return true;
    },
    [eventId, closing, t],
  );

  return {
    members,
    loading,
    error,
    stale,
    /** The lineup is the copy kept on this device, read then. */
    savedAt: shown.savedAt ?? null,
    payoutsOld: old,
    paidSupported,
    payoutDetailsSupported,
    receiptsSupported,
    markAllPaid,
    markingPaid,
    markError,
    reload,
    setPaid,
    settingPaid,
    confirmReceived,
    confirming,
    closeUnconfirmed,
    closing,
  };
}
