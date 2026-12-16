import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { DotText } from '@/app/components/bw';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { Download } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { statementRange, statementTotals, type StatementRow } from '@/lib/payouts';
import { confirmPayoutReceived, getMemberStatement, getMyPayoutPref, type PayoutPref } from '@/lib/services/payouts';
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
 */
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
  zIndex?: number;
}> = ({ open, onClose, bandId, bandName, userId, name, today, formatMoney, zIndex = 110 }) => {
  const t = useT();
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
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

  useEffect(() => {
    if (!open) return;
    setYear(thisYear);
    setMakeError(null);
    setOtherPeriod(false);
    setConfirmError(null);
    setPrefOpen(false);
  }, [open, thisYear]);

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
  };

  const range = useMemo(() => statementRange(year === thisYear ? 'this_year' : 'last_year', today)!, [year, thisYear, today]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRows(null);
    setLoadError(null);
    getMemberStatement(bandId, userId, range.from, range.to).then((res) => {
      if (cancelled) return;
      if (res.error) setLoadError(t('Your money could not be loaded. Check your connection and try again.'));
      else if (res.unavailable) setLoadError(t('Statements arrive with the next update.'));
      else setRows(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, bandId, userId, range, t]);

  const totals = useMemo(() => (rows ? statementTotals(rows, today) : null), [rows, today]);
  // What the gigs already played are worth: paid, sent and not confirmed yet, still due.
  const yearTotal = totals ? Math.round((totals.paid + totals.sent + totals.due) * 100) / 100 : 0;

  const download = async () => {
    if (!rows || making) return;
    setMaking(true);
    setMakeError(null);
    try {
      const blob = await buildStatementPdfReady({ bandName, musician: name, from: range.from, to: range.to, rows, today, formatMoney });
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
        overline={bandName || undefined}
        title={t('My money')}
        footer={
          <PillButton variant="primary" onClick={download} disabled={!rows} loading={making} icon={<Download className="w-[18px] h-[18px]" />}>
            {t('Download statement')}
          </PillButton>
        }
      >
        <div className="dark flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Year')}>
            {[thisYear, thisYear - 1].map((y) => (
              <Selector key={y} size="md" selected={year === y} onClick={() => setYear(y)}>
                {String(y)}
              </Selector>
            ))}
            <button
              type="button"
              onClick={() => setOtherPeriod(true)}
              className="min-h-11 px-2 bw-label-sm underline underline-offset-4 cursor-pointer"
            >
              {t('Another period')}
            </button>
          </div>

          {loadError && <FormError>{loadError}</FormError>}
          {!loadError && !rows && <p className="bw-body-sm text-muted-foreground">{t('Loading…')}</p>}

          {rows && totals && (
            <>
              <div className="rounded-[24px] bg-accent text-accent-foreground px-4 py-4 flex flex-col gap-2 min-w-0" data-testid="my-money-total">
                <span className="bw-label-sm">{t('GIGS PLAYED · {year}', { year })}</span>
                <DotText text={formatMoney(yearTotal)} size={32} label={formatMoney(yearTotal)} />
              </div>
              <div className="grid grid-cols-2 min-[520px]:grid-cols-3 gap-2">
                <div className={tile} data-testid="my-money-paid">
                  <span className="bw-label-xs text-muted-foreground">{t('PAID')}</span>
                  <span className="bw-label-md tabular-nums truncate">{formatMoney(totals.paid)}</span>
                </div>
                {totals.sent > 0 && (
                  <div className={tile} data-testid="my-money-sent">
                    <span className="bw-label-xs text-muted-foreground">{t('NOT CONFIRMED')}</span>
                    <span className="bw-label-md tabular-nums truncate">{formatMoney(totals.sent)}</span>
                  </div>
                )}
                <div className={tile} data-testid="my-money-due">
                  <span className="bw-label-xs text-muted-foreground">{t('DUE', { context: 'payout' })}</span>
                  <span className="bw-label-md tabular-nums truncate">{formatMoney(totals.due)}</span>
                </div>
                <div className={`${tile} col-span-2 min-[520px]:col-span-1`} data-testid="my-money-upcoming">
                  <span className="bw-label-xs text-muted-foreground">{t('COMING UP')}</span>
                  <span className="bw-label-md tabular-nums truncate">{formatMoney(totals.upcoming)}</span>
                </div>
              </div>
              {rows.length === 0 ? (
                <p className="bw-body-sm text-muted-foreground">{t('No gigs in this period.')}</p>
              ) : (
                <StatementGigList rows={rows} today={today} formatMoney={formatMoney} onConfirm={(id) => void confirm(id)} confirming={confirming} />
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
        bandId={bandId}
        bandName={bandName}
        musicians={[{ userId, name }]}
        today={today}
        formatMoney={formatMoney}
        zIndex={zIndex + 20}
      />
    </>
  );
};
