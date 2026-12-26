import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { DotText } from '@/app/components/bw';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { Download } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { moneyByCurrency, moneyIn, statementRange, statementTotals, statementTotalsByCurrency, type StatementRow } from '@/lib/payouts';
import { confirmPayoutReceived, flagPayout, getMemberStatement, getMyPayoutPref, getPayoutNotes, undoOutcome, undoPayoutReceived, type PayoutNote, type PayoutPref } from '@/lib/services/payouts';
import { showAppToast } from '@/lib/appToast';
import { getMemberStatementYears } from '@/lib/services/memberStatementYears';
import { Capacitor } from '@capacitor/core';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { cleanHandle } from '@/lib/payLinks';
import { usePayoutWords } from '@/app/components/event/payoutWords';
import { PayoutPrefSheet } from './PayoutPrefSheet';
import { buildStatementPdfReady, statementFileName } from '@/lib/services/statementPdf';
import { StatementGigList, StatementSheet } from '@/app/components/event/StatementSheet';

/**
 * "My money" (plan F4): the signed-in member's own gigs in a band with
 * their own fee, paid (how and when) or due, the year total, and their own
 * statement PDF.
 *
 * Privacy: the only thing it asks the server is bw_member_statement for the
 * member themselves (207: a member gets only their own rows). No gig fee, no
 * band fund, no expenses, no other musician's line is ever requested.
 *
 * M1 (221): a payout the admin marked reads "Sent" until the member taps
 * "Received" here (or on the gig); and "How I get paid", their own
 * preferred method, set once.
 *
 * Case 187: the year chooser has every year the member has gigs in (not only
 * this year and last), and a member of several bands picks one band or "All
 * bands" (a line per band, each total per currency). Still only their own rows:
 * one bw_member_statement per band, for themselves.
 */
const ALL_BANDS = 'all';
/** What the gigs already played are worth: paid, sent and not confirmed yet, still due. */
const played = (x: { paid: number; sent: number; due: number }): number => Math.round((x.paid + x.sent + x.due) * 100) / 100;

export const MyMoneySheet: React.FC<{
  open: boolean;
  onClose: () => void;
  bandId: string;
  bandName?: string | null;
  /** The signed-in member. */
  userId: string;
  /** Their name, for the statement. */
  name: string;
  /** Their local day, YYYY-MM-DD. */
  today: string;
  formatMoney: (n: number) => string;
  /** A gig to show first (Home's "You're owed" / "sent to you"). */
  focusEventId?: string | null;
  /** That gig's date, YYYY-MM-DD: the statement opens on its year (final total audit #13). */
  focusDate?: string | null;
  zIndex?: number;
  /** The member's bands (187): with more than one, a band chooser with "All bands". `currency`: the band's. */
  bands?: { id: string; name: string; currency?: string | null }[];
}> = ({ open, onClose, bandId, bandName, userId, name, today, formatMoney, focusEventId, focusDate, zIndex = 110, bands }) => {
  const t = useT();
  const thisYear = Number(today.slice(0, 4));
  // The year of the gig it was opened for (a December payout confirmed in January opens last year).
  const focusYear = Number(String(focusDate || '').slice(0, 4));
  const openYear = Number.isInteger(focusYear) && focusYear > 1900 ? focusYear : thisYear;
  const [year, setYear] = useState(openYear);
  // Review L5: the band it was opened for is always one of the chips (and in All bands), even when
  // the list handed in does not have it.
  const bandList = useMemo(() => {
    if (!bands || bands.length === 0) return [];
    // Review L12: a band with no name known here still has a chip that says something.
    const list = bands.some((b) => b.id === bandId) ? bands : [{ id: bandId, name: bandName || t('This band'), currency: null }, ...bands];
    return list.length > 1 ? list : [];
  }, [bands, bandId, bandName, t]);
  const [scope, setScope] = useState<string>(bandId);
  const scopeIds = useMemo(() => (scope === ALL_BANDS ? bandList.map((b) => b.id) : [scope]), [scope, bandList]);
  const scopeKey = scopeIds.join(',');
  const [dataYears, setDataYears] = useState<number[]>([]);
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [otherPeriod, setOtherPeriod] = useState(false);
  const { methods } = usePayoutWords();
  const [confirming, setConfirming] = useState<string | null>(null);
  const online = useOnline();
  const [confirmError, setConfirmError] = useState<string | null>(null);
  // undefined: not loaded, or a database before 221 (the row is not shown).
  const [pref, setPref] = useState<PayoutPref | null | undefined>(undefined);
  const [prefOpen, setPrefOpen] = useState(false);
  // 254: who sent each payout, and "I haven't received this" (null: not on this database).
  const [notes, setNotes] = useState<Record<string, PayoutNote> | null>(null);
  const [flagging, setFlagging] = useState<string | null>(null);
  const [flagDone, setFlagDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setYear(openYear);
    setScope(bandId);
    setMakeError(null);
    setOtherPeriod(false);
    setConfirmError(null);
    setPrefOpen(false);
    setFlagDone(null);
  }, [open, openYear, bandId]);

  // 187: the years with gigs in the bands shown; a failed read keeps this year and last.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDataYears([]);
    void Promise.all(scopeKey.split(',').map((id) => getMemberStatementYears(id, userId))).then((res) => {
      if (!cancelled) setDataYears([...new Set(res.flatMap((r) => r.years))]);
    });
    return () => {
      cancelled = true;
    };
  }, [open, scopeKey, userId]);
  const yearOptions = useMemo(
    () => [...new Set([thisYear, thisYear - 1, year, ...dataYears])].sort((a, b) => b - a),
    [thisYear, year, dataYears],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getMyPayoutPref(userId).then((res) => {
      if (!cancelled) setPref(res.supported && !res.error ? res.data : undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  /** "Received": the member's own payout of one gig closes. */
  const confirm = async (eventId: string) => {
    if (confirming) return;
    // Offline: said before the tap (the line under the list), and not sent (audit 12-15 C-15).
    if (!online) {
      setConfirmError(t('Needs internet: you’re offline.'));
      return;
    }
    setConfirming(eventId);
    setConfirmError(null);
    const res = await confirmPayoutReceived(eventId);
    setConfirming(null);
    if (res.error) {
      setConfirmError(t('Could not save. Check your connection and try again.'));
      return;
    }
    const at = res.data?.received_at || new Date().toISOString();
    setRows((prev) => prev?.map((r) => (r.eventId === eventId ? { ...r, receivedAt: at } : r)) ?? prev);
    // Home's "Your turn" reloads.
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    // 12-20 #176: a tap by mistake is undone from the toast (281: the member's own, right after).
    showAppToast(t('Marked as received'), 'success', { label: t('Undo'), onClick: () => undoReceived(eventId) });
  };

  /** Undo of "Received": the payout reads "sent" again. */
  const undoReceived = async (eventId: string, retry = false) => {
    const res = await undoPayoutReceived(eventId);
    // Review 12-21: refused by the server → an admin; not reached (offline) → Try again.
    const outcome = undoOutcome(res.error, retry);
    if (outcome === 'refused') {
      showAppToast(t('Couldn’t undo. Ask an admin of the band to fix it.'), 'error');
      return;
    }
    if (outcome === 'retry') {
      showAppToast(t('Couldn’t undo. Try again.'), 'error', { label: t('Try again'), onClick: () => undoReceived(eventId, true) });
      return;
    }
    setRows((prev) => prev?.map((r) => (r.eventId === eventId ? { ...r, receivedAt: null } : r)) ?? prev);
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
  };

  const range = useMemo(() => statementRange('custom', today, { from: `${year}-01-01`, to: `${year}-12-31` })!, [year, today]);
  // Which band each gig is of (All bands: a line per band).
  const [bandOf, setBandOf] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRows(null);
    setLoadError(null);
    const ids = scopeKey.split(',');
    void Promise.all(ids.map((id) => getMemberStatement(id, userId, range.from, range.to))).then((all) => {
      if (cancelled) return;
      if (all.some((res) => res.error)) setLoadError(t('Your money could not be loaded. Check your connection and try again.'));
      else if (all.every((res) => res.unavailable)) setLoadError(t('Statements arrive with the next update.'));
      else {
        const of: Record<string, string> = {};
        // A gig with no currency saved is in its band's (another band's may differ from the one on screen).
        const merged = all.flatMap((res, i) => {
          const cur = bandList.find((b) => b.id === ids[i])?.currency;
          return res.data.map((r) => {
            of[r.eventId] = ids[i];
            return r.currency || !cur ? r : { ...r, currency: cur };
          });
        });
        setBandOf(of);
        setRows(ids.length > 1 ? merged.sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId)) : merged);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, scopeKey, bandList, userId, range, t]);

  useEffect(() => {
    if (!open || !rows) return;
    let cancelled = false;
    void getPayoutNotes(rows.filter((r) => r.date < today || r.paidAt).map((r) => r.eventId)).then((res) => {
      if (cancelled) return;
      setNotes(res.supported && !res.error ? Object.fromEntries(res.data.filter((n) => n.userId === userId).map((n) => [n.eventId, n])) : null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, rows, today, userId]);

  /** "I haven't received this": the band's admins are told (254). */
  const flag = async (eventId: string) => {
    if (flagging) return;
    setFlagging(eventId);
    setConfirmError(null);
    const res = await flagPayout(eventId);
    setFlagging(null);
    if (res.error) {
      setConfirmError(t('Could not save. Check your connection and try again.'));
      return;
    }
    const prev = notes?.[eventId];
    setNotes((cur) => ({ ...(cur ?? {}), [eventId]: { eventId, userId, paidBy: prev?.paidBy ?? null, paidByName: prev?.paidByName ?? null, flaggedAt: res.flaggedAt, flagNote: prev?.flagNote ?? null } }));
    setFlagDone(eventId);
  };

  const totals = useMemo(() => (rows ? statementTotals(rows, today) : null), [rows, today]);
  // What the gigs already played are worth: paid, sent and not confirmed yet, still due.
  // Final total audit #4: per currency, so €300 and $200 are never "$500".
  const byCurrency = useMemo(() => (rows ? statementTotalsByCurrency(rows, today) : []), [rows, today]);
  // 2.0: the first thing a musician looks for is what they are still owed.
  const owed = byCurrency.filter((g) => g.totals.due !== 0);
  const [mainTotal, ...otherTotals] = (owed.length ? owed : byCurrency.slice(0, 1)).map((g) => moneyIn(formatMoney, g.currency)(g.totals.due));
  // All bands (187): what each band's gigs played are worth, per currency.
  const bandLines = useMemo(
    () =>
      scope === ALL_BANDS && rows
        ? bandList
            .map((b) => ({ band: b, rows: rows.filter((r) => bandOf[r.eventId] === b.id) }))
            .filter((x) => x.rows.length > 0)
            .map((x) => ({ id: x.band.id, name: x.band.name, total: moneyByCurrency(statementTotalsByCurrency(x.rows, today), played, formatMoney) }))
        : [],
    [scope, rows, bandList, bandOf, today, formatMoney],
  );
  const shownBand = scope === ALL_BANDS ? null : bandList.find((b) => b.id === scope) ?? null;
  const shownBandName = scope === ALL_BANDS ? bandList.map((b) => b.name).join(' · ') : shownBand?.name ?? bandName;

  const download = async () => {
    if (!rows || making) return;
    setMaking(true);
    setMakeError(null);
    try {
      const blob = await buildStatementPdfReady({ bandName: shownBandName, musician: name, from: range.from, to: range.to, rows, today, formatMoney });
      const { shareFile } = await import('@/lib/nativeFiles');
      await shareFile(blob, statementFileName(name, range.from, range.to), { title: t('Payout statement') });
    } catch {
      setMakeError(t('The PDF could not be made. Try again.'));
    }
    setMaking(false);
  };

  const tile = 'rounded-[20px] bg-foreground/[0.08] px-4 py-3 flex flex-col gap-1 min-w-0';

  return (
    <>
      <BwSheet
        open={open}
        onClose={onClose}
        zIndex={zIndex}
        overline={(scope === ALL_BANDS ? t('All bands') : shownBandName) || undefined}
        title={t('My money')}
        footer={
          // One lime button: the money to confirm, when there is some.
          <PillButton variant={totals && totals.sent > 0 ? 'outline' : 'primary'} onClick={download} disabled={!rows} loading={making} icon={<Download className="w-[18px] h-[18px]" />}>
            {/* Phones open the share sheet (D-12). */}
            {Capacitor.isNativePlatform() ? t('Share statement') : t('Download statement')}
          </PillButton>
        }
      >
        <div className="dark flex flex-col gap-4">
          {bandList.length > 0 && (
            // 187: one band, or all of them.
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Band')}>
              {[{ id: ALL_BANDS, name: t('All bands') }, ...bandList].map((b) => (
                <Selector key={b.id} size="md" selected={scope === b.id} onClick={() => setScope(b.id)}>
                  {b.name}
                </Selector>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Year')}>
            {yearOptions.map((y) => (
              <Selector key={y} size="md" selected={year === y} onClick={() => setYear(y)}>
                {String(y)}
              </Selector>
            ))}
            {/* A custom range is one band's statement (review L5): in All bands, pick a band first. */}
            {scope !== ALL_BANDS && (
              <button
                type="button"
                onClick={() => setOtherPeriod(true)}
                className="min-h-11 px-2 bw-label-sm underline underline-offset-4 cursor-pointer"
              >
                {t('Another period')}
              </button>
            )}
          </div>
          {scope === ALL_BANDS && (
            <p className="-mt-2 bw-body-sm text-muted-foreground" data-testid="my-money-period-hint">
              {t('For another period, pick one band.')}
            </p>
          )}

          {loadError && <FormError>{loadError}</FormError>}
          {!loadError && !rows && <p className="bw-body-sm text-muted-foreground">{t('Loading…')}</p>}

          {rows && totals && (
            <>
              <div className="rounded-[24px] bg-foreground/[0.08] px-4 py-4 flex flex-col gap-2 min-w-0" data-testid="my-money-total">
                <span className="bw-label-sm">{t('OWED TO YOU · {year}', { year })}</span>
                <DotText text={mainTotal} size={mainTotal.length > 8 ? 32 : 48} label={mainTotal} />
                {otherTotals.length > 0 && <span className="bw-label-md tabular-nums break-words" data-testid="my-money-total-other">{otherTotals.join(' · ')}</span>}
              </div>
              {bandLines.length > 0 && (
                <ul className="flex flex-col gap-2" aria-label={t('Bands')}>
                  {bandLines.map((l) => (
                    <li key={l.id} className={`${tile} flex-row items-baseline justify-between gap-3`} data-testid="my-money-band-row">
                      <span className="bw-label-md min-w-0 truncate">{l.name}</span>
                      <span className="bw-label-md tabular-nums text-right break-words min-w-0">{l.total}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid grid-cols-2 min-[520px]:grid-cols-3 gap-2">
                <div className={tile} data-testid="my-money-paid">
                  <span className="bw-label-xs text-muted-foreground">{t('PAID')}</span>
                  <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, (x) => x.paid, formatMoney)}</span>
                </div>
                {totals.sent > 0 && (
                  <div className={tile} data-testid="my-money-sent">
                    <span className="bw-label-xs text-muted-foreground">{t('NOT CONFIRMED')}</span>
                    <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, (x) => x.sent, formatMoney)}</span>
                  </div>
                )}
                <div className={tile} data-testid="my-money-played">
                  <span className="bw-label-xs text-muted-foreground">{t('FROM GIGS PLAYED')}</span>
                  <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, played, formatMoney)}</span>
                </div>
                <div className={cn(tile, !(totals.sent > 0) && 'col-span-2 min-[520px]:col-span-1')} data-testid="my-money-upcoming">
                  <span className="bw-label-xs text-muted-foreground">{t('COMING UP')}</span>
                  <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, (x) => x.upcoming, formatMoney)}</span>
                </div>
              </div>
              {rows.length === 0 ? (
                <p className="bw-body-sm text-muted-foreground">{t('No gigs in this period.')}</p>
              ) : (
                <StatementGigList
                  rows={rows}
                  today={today}
                  formatMoney={formatMoney}
                  onConfirm={(id) => void confirm(id)}
                  confirming={confirming}
                  notes={notes ?? undefined}
                  onFlag={notes ? (id) => void flag(id) : undefined}
                  flagging={flagging}
                  focusEventId={focusEventId}
                  bandOf={scope === ALL_BANDS ? (id) => bandList.find((b) => b.id === bandOf[id])?.name : undefined}
                />
              )}
              {(totals.due > 0 || totals.upcoming > 0) && (
                // D-9: who pays and when, without a word about the client.
                <p className="bw-body-sm text-muted-foreground" data-testid="my-money-who-pays">
                  {t('The band’s admins pay you after the gig. You get a notification when your payout is sent.')}
                </p>
              )}
              {flagDone && (
                <p className="bw-body-sm text-muted-foreground" role="status">
                  {t('Done. The band’s admins were told.')}
                </p>
              )}
              {!online && rows.some((r) => !r.receivedAt) && !confirmError && (
                <p className="bw-body-sm text-muted-foreground" data-testid="my-money-offline">{t('Needs internet: you’re offline. Received works again when you’re back online.')}</p>
              )}
              {confirmError && <FormError>{confirmError}</FormError>}
              <p className="bw-body-sm text-muted-foreground">{t('Only you and the band’s admins see this.')}</p>
            </>
          )}
          {pref !== undefined && (
            <div className="flex items-center justify-between gap-3 rounded-[20px] bg-foreground/[0.08] pl-4 pr-2 py-2 min-h-14" data-testid="my-payout-pref">
              <span className="min-w-0 flex flex-col">
                <span className="bw-label-xs text-muted-foreground">{t('HOW I GET PAID')}</span>
                <span className="bw-label-sm truncate">
                  {pref ? [methods[pref.method], cleanHandle(pref.method, pref.handle)].filter(Boolean).join(' · ') : t('Not set')}
                </span>
              </span>
              <button type="button" onClick={() => setPrefOpen(true)} className="shrink-0 min-h-11 px-3 bw-label-sm underline underline-offset-4 cursor-pointer">
                {pref ? t('Change') : t('Add')}
              </button>
            </div>
          )}
          {makeError && <FormError>{makeError}</FormError>}
        </div>
      </BwSheet>
      <PayoutPrefSheet open={open && prefOpen} onClose={() => setPrefOpen(false)} current={pref ?? null} onSaved={setPref} zIndex={zIndex + 20} />
      {/* A custom range: the statement sheet, for this member alone (no picker). */}
      <StatementSheet
        open={open && otherPeriod}
        onClose={() => setOtherPeriod(false)}
        bandId={shownBand?.id ?? bandId}
        bandName={shownBand?.name ?? bandName}
        musicians={[{ userId, name }]}
        today={today}
        formatMoney={formatMoney}
        zIndex={zIndex + 20}
      />
    </>
  );
};
