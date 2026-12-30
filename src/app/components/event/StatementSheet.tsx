import React, { useEffect, useMemo, useState } from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Download } from '@/app/components/icons';
import { Capacitor } from '@capacitor/core';
import { useT } from '@/lib/i18n';
import { toLocalDateString } from '@/lib/dates';
import { moneyByCurrency, moneyIn, payoutDay, statementRange, statementStatus, statementTotals, statementTotalsByCurrency, type FormatMoney, type StatementPeriod, type StatementRow } from '@/lib/payouts';
import { anyCents } from '@/lib/moneyTogether';
import { getMemberStatement, type PayoutNote } from '@/lib/services/payouts';
import { buildStatementPdfReady, statementFileName } from '@/lib/services/statementPdf';
import { usePayoutWords } from './payoutWords';
import { StatusDot, type StatusTone } from '@/app/components/bw/StatusDot';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';

const DOT: Record<'paid' | 'sent' | 'due' | 'upcoming', StatusTone> = { paid: 'yes', sent: 'wait', due: 'wait', upcoming: 'off' };

/**
 * The gigs of a statement: title, date, paid (how and when) / sent, not
 * confirmed / due / coming up, the note, the fee. Shared with "My money"
 * (plan F4), where the member confirms what they received (M1, 221):
 * `onConfirm` puts "Received" under a payout that was sent.
 */
export const StatementGigList: React.FC<{
  rows: StatementRow[];
  today: string;
  formatMoney: FormatMoney;
  /** The member's own statement: confirm a payout that was sent. */
  onConfirm?: (eventId: string) => void;
  /** The gig whose confirmation is being saved. */
  confirming?: string | null;
  /** Who sent each payout and the member's flag (254), by gig. */
  notes?: Record<string, PayoutNote | undefined>;
  /** The member's own statement: "I haven't received this" on a payout sent or owed (254). */
  onFlag?: (eventId: string) => void;
  /** The gig whose flag is being saved. */
  flagging?: string | null;
  /** A gig of a band left (353): the admins can't be asked from here. */
  noFlag?: (eventId: string) => boolean;
  /** I3: the only admin of the gig's band: there is nobody to ask. */
  alone?: (eventId: string) => boolean;
  /** A gig to show first (Home's "You're owed" / "sent to you"): marked and scrolled to. */
  focusEventId?: string | null;
  /** Several bands in one list (My money's All bands): each gig's band name (review L5). */
  bandOf?: (eventId: string) => string | null | undefined;
  /** Read by an admin: what is owed still goes out. */
  toPay?: boolean;
  /** What the list is of, read aloud; the gigs of the statement when not said. */
  label?: string;
  /** Another amount on the page has cents (F2). */
  cents?: boolean;
}> = ({ toPay, label, rows, today, formatMoney, cents: beside, onConfirm, confirming, notes, onFlag, flagging, noFlag, alone, focusEventId, bandOf }) => {
  const t = useT();
  const words = usePayoutWords();
  const cents = beside ?? anyCents(rows.map((r) => r.fee));
  // One word per step (D-7): Coming up › Owed › Sent › Received.
  const statusWord = { paid: t('Received'), sent: t('Sent, not received yet'), due: toPay ? t('Owed', { context: 'toPay' }) : t('Owed', { context: 'payout' }), upcoming: t('Coming up') };
  const firstSent = (rows.find((r) => r.eventId === focusEventId && statementStatus(r, today) === 'sent') ?? rows.find((r) => statementStatus(r, today) === 'sent'))?.eventId;
  // The one lime button: the money to confirm, else the first still owed.
  const turn = (onConfirm && firstSent) || (onFlag ? rows.find((r) => statementStatus(r, today) === 'due' && !notes?.[r.eventId]?.flaggedAt && !noFlag?.(r.eventId) && !alone?.(r.eventId))?.eventId : undefined);
  const focusRef = React.useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (focusEventId) focusRef.current?.scrollIntoView?.({ block: 'center' });
  }, [focusEventId, rows]);
  /** "Sent by Mike · Zelle · Dec 6": who sent it, while the member has not confirmed (D-9). */
  const movedLine = (r: StatementRow, status: string) => {
    const sender = notes?.[r.eventId]?.paidByName?.trim().split(/\s+/)[0];
    if (status !== 'sent' || !sender) return words.line({ paidAt: r.paidAt, paidMethod: r.method, paidOn: r.paidOn, receivedAt: r.receivedAt, closedByAdmin: r.closedByAdmin });
    const on = payoutDay(r);
    return [t('Sent by {name}', { name: sender }), r.method ? words.methods[r.method] : null, on ? words.day(on) : null].filter(Boolean).join(' · ');
  };
  return (
    <ul className={'rounded-[24px] overflow-hidden divide-y divide-border bg-card text-card-foreground'} aria-label={label ?? t('Gigs')}>
      {rows.map((r) => {
        const status = statementStatus(r, today);
        const moved = status === 'paid' || status === 'sent';
        const focused = !!focusEventId && r.eventId === focusEventId;
        const flaggedAt = notes?.[r.eventId]?.flaggedAt ?? null;
        // Nothing agreed for this one: no "$0", and nothing to ask for.
        const noFee = Math.round((Number(r.fee) || 0) * 100) === 0;
        const canFlag = !!onFlag && !noFee && !noFlag?.(r.eventId) && !alone?.(r.eventId) && (status === 'sent' || status === 'due');
        return (
          <li
            key={r.eventId}
            ref={focused ? focusRef : undefined}
            className={cn('flex flex-col gap-2 px-4 py-3', focused && 'bg-foreground/[0.06]')}
            data-status={status}
            data-focused={focused || undefined}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 flex flex-col gap-1">
                <span className="flex items-baseline gap-2 bw-label-xs text-muted-foreground">
                  <StatusDot tone={DOT[status]} className="self-center" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{moved ? movedLine(r, status) : statusWord[status]}</span>
                </span>
                <span className={cn(ROW_TITLE, 'line-clamp-2')}>{r.title}</span>
                <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">{[words.day(r.date), bandOf?.(r.eventId), r.cancelled ? t('The gig was canceled') : null].filter(Boolean).join(' · ')}</span>
                {moved && r.note && <span className="bw-body-sm text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{r.note}</span>}
                {status === 'sent' && !onConfirm && <span className="bw-body-sm text-foreground">{t('Not received yet')}</span>}
                {status === 'paid' && r.closedByAdmin && <span className="bw-body-sm text-muted-foreground break-words">{t('Closed by an admin, without “Received”')}</span>}
                {canFlag && flaggedAt && (
                  <span className="bw-body-sm text-foreground break-words" data-testid="payout-flagged">
                    {status === 'sent' ? t('You told the admins it hasn’t arrived · {date}', { date: words.day(toLocalDateString(new Date(flaggedAt))) }) : t('You reminded the admins · {date}', { date: words.day(toLocalDateString(new Date(flaggedAt))) })}
                  </span>
                )}
              </span>
              {/* Final total audit #4: the fee in its gig's own currency. */}
              {noFee ? (
                <span className="bw-body-sm text-muted-foreground shrink-0 pt-4">{t('No fee set')}</span>
              ) : (
                <span className="bw-label-md tabular-nums shrink-0 pt-4">{moneyIn(formatMoney, r.currency, undefined, cents)(r.fee)}</span>
              )}
            </span>
            {((status === 'sent' && onConfirm) || (canFlag && !flaggedAt)) && (
              <span className="flex flex-wrap items-center gap-2">
                {status === 'sent' && onConfirm && (
                  <>
                    <PillButton
                      size="md"
                      // The first one to confirm is the lime button; the others wait their turn.
                      variant={r.eventId === turn ? 'primary' : 'outline'}
                      fullWidth={false}
                      loading={confirming === r.eventId}
                      disabled={!!confirming}
                      aria-label={t('Received: {title}', { title: r.title })}
                      onClick={() => onConfirm(r.eventId)}
                    >
                      {t('Received')}
                    </PillButton>
                    {!canFlag && <span className="bw-body-sm text-muted-foreground">{t('Tap when the money has arrived.')}</span>}
                  </>
                )}
                {canFlag && !flaggedAt && (
                  <PillButton
                    size="md"
                    variant={status === 'due' && r.eventId === turn ? 'primary' : 'outline'}
                    fullWidth={false}
                    onClick={() => onFlag!(r.eventId)}
                    disabled={!!flagging}
                    // Nobody said an owed fee was sent: a reminder, not "I haven't received this".
                    aria-label={status === 'sent' ? t('I haven’t received this: {title}', { title: r.title }) : t('Remind the admins: {title}', { title: r.title })}
                  >
                    {flagging === r.eventId ? t('Sending…') : status === 'sent' ? t('I haven’t received this') : t('Remind the admins')}
                  </PillButton>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
};

/**
 * Payout statement of one musician for a period (plan F3): this year, last
 * year or a custom range; a short preview, then the PDF.
 *
 * Privacy: the rows come from bw_member_statement (207), which gives an
 * admin any musician of the band and a member only themselves. With one
 * musician (a member's own statement) there is no picker.
 */
export const StatementSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  bandId: string;
  bandName?: string | null;
  musicians: { userId: string; name: string }[];
  /** The musician shown first (default: the first of the list). */
  initialUserId?: string | null;
  /** The reader's local day, YYYY-MM-DD. */
  today: string;
  formatMoney: FormatMoney;
  /** "Generated with BandWith" in the PDF footer (off once the plan includes branding). */
  bandWith?: boolean;
  /** Admins see "Admin only" over the title. */
  adminOnly?: boolean;
  zIndex?: number;
}> = ({ open, onClose, bandId, bandName, musicians, initialUserId, today, formatMoney, bandWith, adminOnly, zIndex = 130 }) => {
  const t = useT();
  const [userId, setUserId] = useState<string | null>(null);
  const [period, setPeriod] = useState<StatementPeriod>('this_year');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [making, setMaking] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setUserId(initialUserId && musicians.some((m) => m.userId === initialUserId) ? initialUserId : musicians[0]?.userId ?? null);
    setPeriod('this_year');
    setFrom('');
    setTo('');
    setMakeError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const range = useMemo(() => statementRange(period, today, { from, to }), [period, today, from, to]);
  const musician = musicians.find((m) => m.userId === userId) ?? null;

  useEffect(() => {
    if (!open || !userId || !range) {
      setRows(null);
      setLoadError(null);
    setFailed(false);
      return;
    }
    let cancelled = false;
    setRows(null);
    setLoadError(null);
    setFailed(false);
    getMemberStatement(bandId, userId, range.from, range.to).then((res) => {
      if (cancelled) return;
      if (res.error) setFailed(true);
      else if (res.unavailable) setLoadError(t('Statements arrive with the next update.'));
      else setRows(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, bandId, userId, range, again, t]);

  const totals = useMemo(() => (rows ? statementTotals(rows, today) : null), [rows, today]);
  // Final total audit #4: one total per currency, never € and $ added up.
  // F2: the fees and the totals over them, all with cents when one has some.
  const cents = anyCents((rows ?? []).map((r) => r.fee));
  const byCurrency = useMemo(() => (rows ? statementTotalsByCurrency(rows, today) : []), [rows, today]);
  const download = async () => {
    if (!rows || !musician || !range || making) return;
    setMaking(true);
    setMakeError(null);
    try {
      const blob = await buildStatementPdfReady({ bandName, musician: musician.name, from: range.from, to: range.to, rows, today, formatMoney, bandWith });
      const { shareFile } = await import('@/lib/nativeFiles');
      await shareFile(blob, statementFileName(musician.name, range.from, range.to), { title: t('Payout statement') });
    } catch {
      setMakeError(t('The PDF could not be made. Try again.'));
    }
    setMaking(false);
  };

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      zIndex={zIndex}
      overline={adminOnly ? t('Admin only') : undefined}
      title={t('Payout statement')}
      footer={
        <PillButton variant="primary" onClick={download} disabled={!rows || !range} loading={making} icon={<Download className="w-[18px] h-[18px]" />}>
          {/* Native: the share sheet opens, nothing is downloaded. */}
          {Capacitor.isNativePlatform() ? t('Share PDF') : t('Download PDF')}
        </PillButton>
      }
    >
      <div className="flex flex-col gap-4">
        {musicians.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Musician')}>
            {musicians.map((m) => (
              <Selector key={m.userId} size="md" selected={userId === m.userId} onClick={() => setUserId(m.userId)}>
                {m.name}
              </Selector>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Period')}>
          <Selector size="md" selected={period === 'this_year'} onClick={() => setPeriod('this_year')}>
            {t('This year')}
          </Selector>
          <Selector size="md" selected={period === 'last_year'} onClick={() => setPeriod('last_year')}>
            {t('Last year')}
          </Selector>
          <Selector size="md" selected={period === 'custom'} onClick={() => setPeriod('custom')}>
            {t('Custom')}
          </Selector>
        </div>
        {period === 'custom' && (
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
            <PillField label={t('From')} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
            <PillField label={t('To')} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </div>
        )}

        {failed && <LoadFailed message={t('Couldn’t load the statement')} onRetry={() => setAgain((n) => n + 1)} />}
        {loadError && <p className="bw-body-sm text-muted-foreground">{loadError}</p>}
        {!loadError && !failed && range && !rows && <SkeletonRows look="plain" />}
        {period === 'custom' && !range && <p className="bw-body-sm text-muted-foreground">{t('Pick the first and the last day.')}</p>}

        {rows && totals && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[20px] bg-card px-4 py-3 flex flex-col gap-1 min-w-0" data-testid="statement-paid">
                <span className="bw-label-xs text-muted-foreground">{t('RECEIVED', { context: 'payout' })}</span>
                <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, (x) => x.paid, formatMoney, undefined, cents)}</span>
              </div>
              {totals.sent > 0 && (
                <div className="rounded-[20px] bg-card px-4 py-3 flex flex-col gap-1 min-w-0" data-testid="statement-sent">
                  <span className="bw-label-xs text-muted-foreground">{t('NOT RECEIVED YET')}</span>
                  <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, (x) => x.sent, formatMoney, undefined, cents)}</span>
                </div>
              )}
              <div className="rounded-[20px] bg-card px-4 py-3 flex flex-col gap-1 min-w-0" data-testid="statement-due">
                <span className="bw-label-xs text-muted-foreground">{adminOnly ? t('OWED', { context: 'toPay' }) : t('OWED', { context: 'payout' })}</span>
                <span className="bw-label-md tabular-nums break-words">{moneyByCurrency(byCurrency, (x) => x.due, formatMoney, undefined, cents)}</span>
              </div>
            </div>
            {totals.closed > 0 && (
              // "Received" is only what the musician confirmed.
              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="statement-closed">
                {t('{amount} closed by the admin', { amount: moneyByCurrency(byCurrency, (x) => x.closed, formatMoney, undefined, cents) })}
              </p>
            )}
            {rows.length === 0 ? (
              <EmptyState>{t('No gigs in this period.')}</EmptyState>
            ) : (
              <StatementGigList rows={rows} today={today} formatMoney={formatMoney} cents={cents} toPay={adminOnly} />
            )}
          </>
        )}
        {makeError && <FormError>{makeError}</FormError>}
      </div>
    </BwSheet>
  );
};
