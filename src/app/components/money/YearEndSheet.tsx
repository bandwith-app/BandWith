import React, { useEffect, useMemo, useState } from 'react';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { AlertTriangle, Download } from '@/app/components/icons';
import { BwSheet, Tag } from '@/app/components/bw/Screen';
import { FormError, PillButton, Selector } from '@/app/components/bw/Form';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { Toggle } from '@/app/components/bw/Toggle';
import { useT, intlLocale } from '@/lib/i18n';
import { currencySymbol } from '@/lib/currency';
import { todayLocal } from '@/lib/dates';
import { formatMoneyExact } from '@/lib/services/quoteMath';
import { getBandPricing } from '@/lib/services/pricing';
import { getMoneyOverviewRows } from '@/lib/services/moneyOverview';
import { getW9Flags, setW9OnFile } from '@/lib/services/payeeTax';
import { payoutMethodLabels } from '@/lib/services/statementPdf';
import type { OverviewRows } from '@/lib/moneyOverview';
import {
  expensesCsv,
  exportFileName,
  incomeCsv,
  isUsBand,
  payeeKey,
  payoutsCsv,
  yearEndCsv,
  yearEndPack,
  type ExportLabels,
  type YearEndPayee,
} from '@/lib/moneyExports';
import { SkeletonRows } from '@/app/components/ui/EmptyState';

/**
 * "Exports & year-end" (plan F7, decision D7). Admins only: it is mounted
 * only for an admin and everything it reads refuses anyone else
 * (bw_money_overview, band_payee_tax behind RLS, bw_set_w9_on_file).
 *
 * CSV files by payment date (income, expenses, payouts) and the year-end
 * totals per musician and deputy. A US band also sees whether each W-9 is
 * on file (a tick the admin keeps) and who reaches the 1099-NEC threshold:
 * helpers from dated tables, labeled "not tax advice". Other countries get
 * the totals only.
 */
export interface YearEndSheetProps {
  open: boolean;
  onClose: () => void;
  bandId: string;
  bandName: string;
  /** The band's currency code, when the caller knows it (else the gigs'). */
  currency?: string | null;
  /** Today's year (tests pass a fixed one). */
  thisYear?: number;
  /** bands.time_zone (216): says whether a band with no country is American. */
  timeZone?: string | null;
  zIndex?: number;
}

type FileKind = 'income' | 'expenses' | 'payouts' | 'year_end';

export const YearEndSheet: React.FC<YearEndSheetProps> = ({ open, onClose, bandId, bandName, currency, thisYear, timeZone, zIndex }) => {
  const t = useT();
  const nowYear = thisYear ?? new Date().getFullYear();
  const [year, setYear] = useState(nowYear);
  const [rows, setRows] = useState<OverviewRows | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const [us, setUs] = useState(false);
  const [bandCurrency, setBandCurrency] = useState<string | null>(currency ?? null);
  const [w9, setW9] = useState<Set<string>>(new Set());
  /** Before 213: no W-9 column. */
  const [w9Missing, setW9Missing] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [making, setMaking] = useState<FileKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setYear(nowYear);
  }, [open, nowYear]);

  // The band: US or not (its country, else its time zone), and its W-9 ticks.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void Promise.all([getBandPricing(bandId).catch(() => null), getW9Flags(bandId)]).then(([pricing, flags]) => {
      if (cancelled) return;
      const cur = pricing?.currency || currency || null;
      setBandCurrency(cur);
      setUs(isUsBand({ country: pricing?.country ?? null, time_zone: timeZone }));
      setW9(flags.onFile);
      setW9Missing(flags.missing || !!flags.error);
    });
    return () => {
      cancelled = true;
    };
  }, [open, bandId, currency, timeZone]);

  // The year's rows.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRows(null);
    setLoadError(null);
    setFailed(false);
    setError(null);
    void getMoneyOverviewRows(bandId, `${year}-01-01`, `${year}-12-31`).then((res) => {
      if (cancelled) return;
      if (res.missing) setLoadError(t('Exports arrive with the next update.'));
      else if (res.error || !res.data) setFailed(true);
      else setRows(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [open, bandId, year, again, t]);

  const code = (bandCurrency || rows?.gigs.find((g) => g.currency)?.currency || 'USD').toUpperCase();
  const money = (v: number) => formatMoneyExact(v, currencySymbol(code), intlLocale());
  const usPack = us && !w9Missing;
  // One total per currency (180): the band's currency; a gig in another one apart, in its own.
  const pack = useMemo(() => (rows ? yearEndPack(rows, { year, us: usPack, w9, currency: code, today: todayLocal() }) : null), [rows, year, usPack, w9, code]);
  const moneyIn = (v: number, cur: string) => formatMoneyExact(v, currencySymbol(cur), intlLocale());
  const otherSums = (list: { currency: string; v: number }[]) => list.filter((o) => o.v > 0).map((o) => moneyIn(o.v, o.currency)).join(' · ');
  // Review M3: sent and not confirmed yet, one figure per currency (the band's first), never added together.
  const waiting = pack
    ? [pack.totals.unconfirmed > 0 ? money(pack.totals.unconfirmed) : '', otherSums(pack.otherTotals.map((o) => ({ currency: o.currency, v: o.unconfirmed })))].filter(Boolean).join(' · ')
    : '';

  // Closed by an admin, never confirmed: said under "Received", per currency too.
  const closed = pack
    ? [pack.totals.closed > 0 ? money(pack.totals.closed) : '', otherSums(pack.otherTotals.map((o) => ({ currency: o.currency, v: o.closed })))].filter(Boolean).join(' · ')
    : '';

  const labels = (): ExportLabels => ({
    date: t('Date'),
    gigDate: t('Gig date'),
    gig: t('Gig'),
    client: t('Client'),
    kind: t('Type'),
    amount: t('Amount'),
    currency: t('Currency'),
    note: t('Note'),
    deposit: t('Deposit'),
    balance: t('Balance'),
    payment: t('Payment'),
    approx: t('Recorded before payment dates existed: the gig’s date is used'),
    category: t('Category'),
    title: t('Description'),
    distance: t('Distance'),
    unit: t('Unit'),
    rate: t('Rate'),
    irsRate: t('IRS mileage rate on that date'),
    paidOn: t('Sent on'),
    musician: t('Musician'),
    method: t('Method'),
    methods: payoutMethodLabels(t),
    name: t('Name'),
    type: t('Type'),
    member: t('Musician'),
    deputy: t('Sub'),
    gigs: t('Gigs'),
    paidInYear: t('Received by musicians in {year}', { year: '{year}' }),
    stillToPay: t('Still owed for {year}', { year }),
    unconfirmed: t('Sent, not received yet'),
    closed: t('Closed by the admin'),
    agreed: t('Agreed (money sent to subs is not recorded)'),
    noFee: t('No fee set'),
    w9: t('W-9 on file'),
    reaches1099: t('At or over the 1099-NEC threshold'),
    yes: t('Yes'),
    no: t('No'),
    total: t('Total'),
    threshold: t('1099-NEC threshold for payments made in {year}: {amount}', { year: '{year}', amount: '{amount}' }),
    notAdvice: t('A helper for your records, not tax advice. Check with your accountant.'),
    unknown: t('Unknown musician'),
    untitled: t('Untitled'),
  });

  const download = async (kind: FileKind) => {
    if (!rows || !pack || making) return;
    setMaking(kind);
    setError(null);
    try {
      const l = labels();
      const text =
        kind === 'income'
          ? incomeCsv(rows, year, l, code)
          : kind === 'expenses'
            ? expensesCsv(rows, year, l, { us, currency: code })
            : kind === 'payouts'
              ? payoutsCsv(rows, year, l, code)
              : yearEndCsv(pack, l, code, money);
      const { shareFile } = await import('@/lib/nativeFiles');
      await shareFile(new Blob([text], { type: 'text/csv;charset=utf-8' }), exportFileName(bandName, kind, year), { title: t('Exports & year-end') });
    } catch {
      setError(t('The file could not be made. Try again.'));
    }
    setMaking(null);
  };

  const toggleW9 = async (p: YearEndPayee, on: boolean) => {
    const key = payeeKey(p.kind, p.id);
    if (saving) return;
    setSaving(key);
    setError(null);
    const res = await setW9OnFile(bandId, p.kind, p.id, on);
    setSaving(null);
    if (res.error || res.data === null) {
      setError(t('Could not save. Try again.'));
      return;
    }
    setW9((prev) => {
      const next = new Set(prev);
      if (res.data) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const gigsText = (n: number) => (n === 1 ? t('{count} gig', { count: n }) : t('{count} gigs', { count: n }));

  return (
    <BwSheet
      open={open}
      onClose={onClose}
      zIndex={zIndex}
      closeLabel={t('Close sheet')}
      overline={t('Admin only')}
      title={t('Exports & year-end')}
      footer={
        <BottomAction words={t('Download')} about={t('Year-end totals (CSV)')} spoken={t('Year-end totals (CSV)')}
          variant="primary"
          onClick={() => void download('year_end')}
          disabled={!pack}
          loading={making === 'year_end'}
          icon={<Download className="w-[18px] h-[18px]" />}
         />
      }
    >
      <div className="flex flex-col gap-5" data-testid="year-end-sheet">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Year')}>
          {[nowYear, nowYear - 1].map((y) => (
            <Selector key={y} size="md" selected={year === y} onClick={() => setYear(y)}>
              {String(y)}
            </Selector>
          ))}
        </div>

        {failed && <LoadFailed message={t('Couldn’t load the numbers')} onRetry={() => setAgain((n) => n + 1)} />}
        {loadError && <p className="bw-body-sm text-muted-foreground">{loadError}</p>}
        {!loadError && !failed && !rows && <SkeletonRows look="plain" />}

        {rows && pack && (
          <>
            <section className="flex flex-col gap-2" aria-label={t('CSV by payment date')}>
              <span className="bw-label-sm text-muted-foreground">{t('CSV by payment date')}</span>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['income', t('Income')],
                    ['expenses', t('Expenses')],
                    ['payouts', t('Payouts')],
                  ] as [FileKind, string][]
                ).map(([kind, label]) => (
                  <PillButton
                    key={kind}
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    loading={making === kind}
                    disabled={making !== null && making !== kind}
                    icon={<Download className="w-4 h-4" />}
                    onClick={() => void download(kind)}
                    data-testid={`export-${kind}`}
                  >
                    {label}
                  </PillButton>
                ))}
              </div>
              <p className="bw-body-sm text-muted-foreground">
                {t('Each row is on the day the money was recorded, for your spreadsheet or your accountant.')}
              </p>
            </section>

            <section className="flex flex-col gap-3" aria-label={t('Year-end totals')}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="bw-label-sm text-muted-foreground">{t('Year-end totals · {year}', { year })}</span>
                <span className="bw-label-sm tabular-nums min-w-0 text-right [overflow-wrap:anywhere]" data-testid="year-end-paid">
                  {[money(pack.totals.paid), otherSums(pack.otherTotals.map((o) => ({ currency: o.currency, v: o.paid })))].filter(Boolean).join(' · ')}
                </span>
              </div>
              {closed && (
                <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="year-end-closed-total">
                  {t('{amount} closed by the admin', { amount: closed })}
                </p>
              )}
              {waiting && (
                <p className="rounded-[16px] bg-card px-4 py-3 bw-body-sm [overflow-wrap:anywhere]" role="note" data-testid="year-end-waiting">
                  {t('{amount} was sent and is waiting for the musician’s “Received”. It counts once they tap it.', { amount: waiting })}
                </p>
              )}
              {pack.payees.length === 0 ? (
                <p className="bw-body-sm text-muted-foreground">{t('No musician was booked or received money in {year}.', { year })}</p>
              ) : (
                <ul className="flex flex-col">
                  {pack.payees.map((p) => {
                    const key = payeeKey(p.kind, p.id);
                    const member = p.kind === 'member';
                    // 180: their money on gigs in other currencies, each in its own; no "$0.00" for someone paid only in those.
                    // Review M3: a member's paid, still to pay and sent-not-confirmed stay apart, per currency, as in the band's currency.
                    const otherMember = member ? p.other.filter((o) => o.paid > 0 || o.due > 0 || o.unconfirmed > 0 || o.closed > 0) : [];
                    const other = member ? '' : otherSums(p.other.map((o) => ({ currency: o.currency, v: o.agreed })));
                    const onlyOther = (otherMember.length > 0 || !!other) && (member ? p.paid + p.due + p.unconfirmed + p.closed : p.agreed) === 0;
                    return (
                      <li key={key} className="flex flex-col gap-2 py-3 border-t border-border first:border-t-0 min-w-0" data-testid="year-end-row" data-payee={key}>
                        <div data-large-stack className="flex items-baseline justify-between gap-3 min-w-0">
                          <span className="flex items-baseline gap-2 min-w-0">
                            <span className={PERSON_NAME}>{p.name || t('Unknown musician')}</span>
                            <span className="bw-body-sm text-muted-foreground shrink-0">
                              {member ? gigsText(p.gigs) : `${t('Sub')} · ${gigsText(p.gigs)}`}
                            </span>
                          </span>
                          {!onlyOther && (!member && !(p.agreed > 0) ? <span className="bw-body-sm text-muted-foreground shrink-0">{t('No fee set')}</span> : <span className="bw-label-md shrink-0 tabular-nums">{money(member ? p.paid : p.agreed)}</span>)}
                        </div>
                        {!onlyOther && (
                          <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                            {member
                              ? t('Received in {year} · {due} still owed for {year}', { year, due: money(p.due) })
                              : t('Agreed for {year}. BandWith does not record money sent to subs.', { year })}
                          </p>
                        )}
                        {other && (
                          <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="year-end-other">
                            {t('Also on gigs in other currencies: {amounts}', { amounts: other })}
                          </p>
                        )}
                        {member && p.unconfirmed > 0 && (
                          <p className="bw-body-sm text-foreground [overflow-wrap:anywhere]" data-testid="year-end-unconfirmed">
                            {t('Sent, not received yet: {amount}', { amount: money(p.unconfirmed) })}
                          </p>
                        )}
                        {member && p.closed > 0 && (
                          <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="year-end-closed">
                            {t('{amount} closed by the admin', { amount: money(p.closed) })}
                          </p>
                        )}
                        {otherMember.map((o) => (
                          <div key={o.currency} className="flex flex-col gap-1 min-w-0" data-testid="year-end-other" data-currency={o.currency}>
                            {/* Review 12-21 (4): no "Paid 0 · still to pay 0" line when only sent money is there. */}
                            {(o.paid > 0 || o.due > 0) && (
                              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="year-end-other-paid">
                                {t('Also on gigs in other currencies: {amounts}', {
                                  amounts: t('Received {paid} · still owed {due}', { paid: moneyIn(o.paid, o.currency), due: moneyIn(o.due, o.currency) }),
                                })}
                              </p>
                            )}
                            {o.unconfirmed > 0 && (
                              <p className="bw-body-sm text-foreground [overflow-wrap:anywhere]" data-testid="year-end-unconfirmed">
                                {t('Sent, not received yet: {amount}', { amount: moneyIn(o.unconfirmed, o.currency) })}
                              </p>
                            )}
                            {o.closed > 0 && (
                              <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="year-end-closed">
                                {t('{amount} closed by the admin', { amount: moneyIn(o.closed, o.currency) })}
                              </p>
                            )}
                          </div>
                        ))}
                        {pack.us && (
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                            <span className="flex flex-wrap items-center gap-2 min-w-0">
                              {p.reaches1099 && <span className="bw-label-sm">{t('1099-NEC')}</span>}
                              {p.reaches1099 && !p.w9OnFile && (
                                <span className="inline-flex items-center gap-1.5 bw-label-sm">
                                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
                                  {t('W-9 missing')}
                                </span>
                              )}
                            </span>
                            {p.flaggable ? (
                              <label className="flex items-center gap-2 shrink-0">
                                <span className="bw-label-sm">{t('W-9 on file')}</span>
                                <Toggle
                                  checked={!!p.w9OnFile}
                                  disabled={saving !== null}
                                  onCheckedChange={(on) => void toggleW9(p, on)}
                                  aria-label={t('W-9 on file · {name}', { name: p.name || t('Unknown musician') })}
                                />
                              </label>
                            ) : (
                              <span className="bw-body-sm text-muted-foreground">{t('No longer in your subs')}</span>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {pack.us && pack.threshold && (
                <p className="rounded-[16px] bg-card px-4 py-3 bw-body-sm" role="note" data-testid="year-end-us-note">
                  {t('1099-NEC threshold for payments made in {year}: {amount}', { year: pack.threshold.asOf, amount: money(pack.threshold.amount) })}
                  {'. '}
                  {t('BandWith keeps only a yes or no for the W-9, never the form.')} {t('A helper for your records, not tax advice. Check with your accountant.')}
                </p>
              )}
              {us && w9Missing && (
                <p className="bw-body-sm text-muted-foreground" data-testid="year-end-w9-later">
                  {t('W-9 flags and the 1099-NEC check arrive with the next update.')}
                </p>
              )}
            </section>
          </>
        )}
        {error && <FormError>{error}</FormError>}
      </div>
    </BwSheet>
  );
};
