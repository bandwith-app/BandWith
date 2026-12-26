import React, { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { StatusDot } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { EventData } from '@/app/components/dashboard/EventCard';
import { useT, dateName, intlLocale, localDecimal } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { BandDot, Metric } from '@/app/components/bw';
import type { BandColor } from '@/lib/bandColor';
import { BackButton, Selector } from '@/app/components/bw/Form';
import { Card } from '@/app/components/bw/Screen';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { currencySymbol, getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { isBillableEvent as isBillable, pastPayKinds, pastPayState, pastYearMoney } from '@/lib/pastPayment';
import { ALL_BANDS, matchesBandFilter, type BandFilter } from '@/lib/bandFilter';
import { paymentsKey, usePastReceived } from '@/app/hooks/usePastReceived';
import { isCancelledGig } from '@/lib/eventStatus';

interface PastEventsViewProps {
  onClose: () => void;
  allEvents: EventData[];
  onEventClick: (event: EventData) => void;
  isAdmin?: boolean;
  /** Role in an event's band (events come from every band). Default: `isAdmin`. */
  isAdminOfBand?: (bandId: string) => boolean;
  /** `currency`: the band's (pricing_currency), for its gigs with none saved (186). */
  bands?: Array<{ id: string; name: string; color?: BandColor; currency?: string | null }>;
  /** The calendar's band filter `allEvents` went through: the money received is of the same bands. */
  bandFilter?: BandFilter;
  userFeeMap?: Record<string, number>;
  /** The viewer's own payout (paid or not), by event id, on gigs they don't manage. */
  userPaidMap?: Record<string, boolean>;
  /** The events could not be read and there is no kept copy. */
  loadFailed?: boolean;
  onRetry?: () => void;
}

const normalizeDateStr = (rawDate: string | undefined): string | null => {
  if (!rawDate) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return rawDate;
  if (rawDate.includes('T')) return rawDate.split('T')[0];
  const parsed = parseLocalDate(rawDate);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return rawDate;
};

const parseFee = (price?: string) => {
  const n = parseFloat(price?.replace(/[^0-9.]/g, '') || '0');
  return Number.isFinite(n) ? n : 0;
};

/** A gig's fee, short, in the gig's saved currency when it has one (180), else the band's. */
const shortEuro = (v: number, currency?: string | null) => {
  const s = /^[A-Za-z]{3}$/.test(String(currency ?? '').trim()) ? currencySymbol(String(currency).trim().toUpperCase()) : sym();
  return v >= 1000 ? `${s}${localDecimal((v / 1000).toFixed(v % 1000 === 0 ? 0 : 1))}k` : `${s}${v.toLocaleString(intlLocale())}`;
};

const PAY_FILTERS = ['All', 'Paid', 'Unpaid'] as const;
type PayFilter = (typeof PAY_FILTERS)[number];

export const PastEventsView: React.FC<PastEventsViewProps> = ({
  onClose,
  allEvents,
  onEventClick,
  isAdmin = true,
  isAdminOfBand,
  bands = [],
  bandFilter = ALL_BANDS,
  userFeeMap = {},
  userPaidMap = {},
  loadFailed,
  onRetry,
}) => {
  const t = useT();
  const { code: currencyCode } = useCurrency(); // re-render money labels when the band currency changes
  const [payFilter, setPayFilter] = useState<PayFilter>('All');

  const todayStr = useMemo(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);
  const currentYear = todayStr.slice(0, 4);

  // Past events the viewer may see (members never see unconverted quotes)
  const rawPastEvents = useMemo(() => {
    return allEvents.filter((e) => {
      const norm = normalizeDateStr(e.date);
      if (!norm || norm >= todayStr) return false;
      if (!isAdmin && ((e.status as string) === 'QUOTE' || (e.status as string) === 'QUOTED' || e.eventType === 'quote')) return false;
      return true;
    });
  }, [allEvents, todayStr, isAdmin]);

  const unread = !!loadFailed && rawPastEvents.length === 0;

  // Review L2: the deposit recorded as received (the overview's rule) and whether a payout sent to
  // the viewer was confirmed (My money's rule), for the gigs where it matters.
  const managesGig = (e: EventData) => (e.band_id ? (isAdminOfBand ? isAdminOfBand(e.band_id) : isAdmin) : true);
  const depositGigs = rawPastEvents
    .filter((e) => e.eventId && e.quoteId && e.depositPaid && e.paymentStatus !== 'paid' && (isBillable(e) || e.cancelled) && managesGig(e))
    .map((e) => ({ eventId: e.eventId as string, quoteId: e.quoteId as string }));
  const sentGigs = rawPastEvents.filter((e) => e.eventId && userPaidMap[e.eventId] === true && isBillable(e)).map((e) => e.eventId as string);
  // What came in this year, by the day it came in, for the bands the viewer manages (Analytics' "Money in").
  const managedBands = bands.filter((b) => matchesBandFilter(b.id, bandFilter) && (isAdminOfBand ? isAdminOfBand(b.id) : isAdmin)).map((b) => ({ id: b.id, currency: b.currency }));
  const { depositReceived, ownConfirmed, clientReceived } = usePastReceived(depositGigs, sentGigs, managedBands, currentYear, paymentsKey(allEvents.filter((e) => e.band_id && managesGig(e))));

  // Payment shown per gig: the client's payment where the viewer manages the
  // gig (band admin, own personal gig), else their own payout when known.
  // A member's payout sent but not confirmed yet is not paid to them (the
  // Received total's rule): its row, the filters and the count agree.
  const payStateOf = useMemo(() => {
    const manages = (e: EventData) => (e.band_id ? (isAdminOfBand ? isAdminOfBand(e.band_id) : isAdmin) : true);
    return (e: EventData) => {
      const pay = pastPayState(e, manages(e), userPaidMap);
      const sentOnly = pay?.kind === 'own' && pay.paid && !!e.eventId && ownConfirmed[e.eventId] === false;
      return pay ? { ...pay, paid: pay.paid && !sentOnly, sentOnly } : null;
    };
  }, [isAdminOfBand, isAdmin, userPaidMap, ownConfirmed]);
  // Which payment the filter is about (none known: no filter).
  const payKinds = useMemo(() => pastPayKinds(rawPastEvents.map(payStateOf)), [rawPastEvents, payStateOf]);
  const activePayFilter: PayFilter = payKinds ? payFilter : 'All';

  const unpaidCount = useMemo(
    () => rawPastEvents.filter((e) => payStateOf(e)?.paid === false).length,
    [rawPastEvents, payStateOf],
  );

  // Filtered past events (Figma: All / Paid / Unpaid)
  const filteredEvents = useMemo(() => {
    let result = [...rawPastEvents];
    if (activePayFilter === 'Paid') result = result.filter((e) => payStateOf(e)?.paid === true);
    if (activePayFilter === 'Unpaid') result = result.filter((e) => payStateOf(e)?.paid === false);

    // Sort descending (most recent past first)
    result.sort((a, b) => {
      const dateA = normalizeDateStr(a.date) || '';
      const dateB = normalizeDateStr(b.date) || '';
      return dateB.localeCompare(dateA);
    });

    return result;
  }, [rawPastEvents, activePayFilter, payStateOf]);

  // Metrics: gigs played this calendar year (rehearsals and quotes excluded), and their money
  // split into received and still to collect (186), in the band's currency; other currencies apart.
  // Still to collect also keeps the earlier years' gigs not paid yet (review L8).
  const metrics = useMemo(() => {
    const gigsCount = rawPastEvents.filter((e) => isBillable(e) && normalizeDateStr(e.date)?.startsWith(currentYear)).length;
    const manages = (e: EventData) => (e.band_id ? (isAdminOfBand ? isAdminOfBand(e.band_id) : isAdmin) : true);
    const money = pastYearMoney(
      rawPastEvents.map((e) => ({
        ...e,
        date: normalizeDateStr(e.date) ?? undefined,
        depositReceivedAmount: e.eventId && depositReceived[e.eventId] != null ? depositReceived[e.eventId] : null,
      })),
      {
        year: currentYear,
        manages: (e) => manages(e as EventData),
        ownFee: userFeeMap,
        ownPaid: userPaidMap,
        ownConfirmed,
        clientReceived,
        mainCurrency: currencyCode,
        bandCurrency: (id) => bands.find((b) => b.id === id)?.currency,
      },
    );
    const short = (v: number) =>
      v >= 1000 ? `${sym()}${localDecimal((v / 1000).toFixed(v % 1000 === 0 ? 0 : 1))}K` : `${sym()}${v.toLocaleString(intlLocale())}`;
    const others = (m: Record<string, number>) =>
      Object.entries(m)
        .filter(([, v]) => v > 0)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, v]) => formatQuoteMoney(v, currencySymbol(code), intlLocale()))
        .join(' · ');
    return { gigsCount, ...money, receivedText: short(money.received), toCollectText: short(money.toCollect), otherIn: others(money.otherReceived), otherDue: others(money.otherToCollect) };
  }, [rawPastEvents, isAdmin, isAdminOfBand, userFeeMap, userPaidMap, currentYear, currencyCode, bands, depositReceived, ownConfirmed, clientReceived]);

  // Group the list by month (Figma: "NOVEMBER 2026" headings).
  const groups = useMemo(() => {
    const out: { key: string; label: string; events: EventData[] }[] = [];
    filteredEvents.forEach((event) => {
      const norm = normalizeDateStr(event.date);
      const key = norm ? norm.slice(0, 7) : 'tbd';
      let label = t('Date TBD');
      if (norm) {
        const d = parseLocalDate(norm);
        if (!isNaN(d.getTime())) label = d.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' });
      }
      const last = out[out.length - 1];
      if (last && last.key === key) last.events.push(event);
      else out.push({ key, label, events: [event] });
    });
    return out;
  }, [filteredEvents, t]);

  // userFeeMap only holds the viewer's fee on gigs of bands they don't manage.
  const feeFor = (event: EventData) =>
    event.eventId && userFeeMap[event.eventId] != null ? userFeeMap[event.eventId] : parseFee(event.price);

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{
        overscrollBehaviorX: 'none',
        touchAction: 'pan-y',
      }}
    >
      {/* Figma "Top Bar": back + H2 title on one 56pt row */}
      <header className="sticky top-0 z-30 bg-background px-4" style={{ paddingTop: 'var(--safe-top)' }}>
        <div className="h-14 flex items-center gap-3">
          <BackButton onClick={onClose} />
          <h1 className="bw-h2 flex-1 min-w-0 truncate">{t('Past Events')}</h1>
          <AcademyHelpButton article="past-events" />
        </div>
      </header>

      <div
        className="flex-1 flex flex-col gap-4 px-4 pt-2 max-w-[700px] w-full mx-auto"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 40px)' }}
      >
        {/* Metrics (Figma Metric: label, dot value, 4×12 meter) */}
        <div className="grid grid-cols-2 min-[720px]:grid-cols-3 gap-x-8 gap-y-6">
          {/* 186: only the money that came in counts as received; the rest is still to collect. One dot per 500. */}
          <Metric label={t('Received in {year}', { year: currentYear })} value={unread ? '—' : metrics.receivedText} fill={metrics.received / (48 * 500)} />
          {/* Review L8: earlier years' unpaid gigs too (on January 1, December's stay). */}
          <Metric label={t('Still to collect')} value={unread ? '—' : metrics.toCollectText} fill={metrics.toCollect / (48 * 500)} />
          {/* One dot per gig played */}
          <Metric label={t('Played in {year}', { year: currentYear })} value={unread ? '—' : metrics.gigsCount} fill={metrics.gigsCount / 48} />
        </div>
        {(metrics.otherIn || metrics.otherDue) && (
          // 180: a gig saved in another currency is never added into the figures above.
          <p className="-mt-2 bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="past-other-currencies">
            {[
              metrics.otherIn ? t('Received in other currencies: {amounts}.', { amounts: metrics.otherIn }) : null,
              metrics.otherDue ? t('Still to collect in other currencies: {amounts}.', { amounts: metrics.otherDue }) : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        )}

        {/* Payment filter (Figma Selector MD: All / Paid / Unpaid n): the
            client's payment for admins, the member's own payout for members;
            hidden when no payment state is known. */}
        {payKinds && (
          <div className="flex items-center gap-2 shrink-0 overflow-x-auto -mx-4 px-4 [scrollbar-width:none]">
            {PAY_FILTERS.map((f) => (
              <Selector
                key={f}
                size="md"
                selected={activePayFilter === f}
                onClick={() => setPayFilter(f)}
                count={f === 'Unpaid' && unpaidCount > 0 ? unpaidCount : undefined}
              >
                {f === 'All'
                  ? t('All')
                  : payKinds === 'client'
                  ? (f === 'Paid' ? t('Client paid') : t('Client unpaid'))
                  : payKinds === 'own'
                  ? (f === 'Paid' ? t('Received') : t('Not received yet'))
                  : (f === 'Paid' ? t('Paid') : t('Unpaid'))}
              </Selector>
            ))}
          </div>
        )}

        {/* Event rows grouped by month */}
        {unread ? (
          <LoadFailed message={t('Couldn’t load your dates')} onRetry={onRetry} />
        ) : groups.length > 0 ? (
          groups.map((group) => (
            <section key={group.key} className="flex flex-col gap-4">
              <h2 className="bw-label-md text-foreground">{group.label}</h2>
              {group.events.map((event) => {
                const status = event.status?.toUpperCase();
                const isRehearsal = status === 'REHEARSAL';
                const isGig = status === 'CONFIRMED' || status === 'COMPLETED';
                const isQuote = status === 'QUOTED' || status === 'QUOTE';
                // Client payment (who manages the gig) or own payout (members).
                const pay = payStateOf(event);
                const isPaid = !!pay?.paid;
                // The member's own payout sent by the band but not confirmed yet: not received
                // (as "Received" above counts it, My money's rule), so not "Received" either.
                const sentOnly = !!pay?.sentOnly;
                const statusLabel = isCancelledGig(event)
                  ? t('CANCELED')
                  : pay
                  ? pay.kind === 'client'
                    ? (pay.paid ? t('Client paid') : t('Client unpaid'))
                    : sentOnly
                    ? t('Sent, not received yet')
                    : (pay.paid ? t('Received') : t('Owed', { context: 'payout' }))
                  : isGig ? '' : isRehearsal ? t('Rehearsal') : isQuote ? t('Quote') : t('Draft');
                const norm = normalizeDateStr(event.date);
                const d = norm ? parseLocalDate(norm) : null;
                const valid = d && !isNaN(d.getTime());
                const day = valid ? String(d!.getDate()).padStart(2, '0') : '--';
                const mon = valid ? dateName(d!, { month: 'short' }) : t('TBD');
                const fee = isGig ? feeFor(event) : 0;
                // People in several bands: the band's dot before its name (lib/bandColor).
                const bandColor = bands.length > 1 && event.band_id ? bands.find((b) => b.id === event.band_id)?.color : undefined;
                const meta = [
                  (!isAdmin || bandColor) && bands.length > 1 ? event.band_name : null,
                  event.location?.split(',')[0] || event.clientName,
                ]
                  .filter(Boolean)
                  .join(' · ');

                // Review L1: no currency saved: the gig's own band's, never the band on screen's.
                const feeText = fee > 0 ? shortEuro(fee, event.band_id ? event.currency || bands.find((b) => b.id === event.band_id)?.currency : null) : '';

                return (
                  <motion.button
                    type="button"
                    key={event.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    onClick={() => onEventClick(event)}
                    className="w-full flex items-center gap-4 p-3 pr-4 rounded-[24px] bg-card text-card-foreground text-left active:scale-[0.99] transition-transform"
                  >
                    <span className="w-[52px] h-14 rounded-full bg-accent-past text-accent-past-foreground flex flex-col items-center justify-center shrink-0">
                      <span className="bw-num">{day}</span>
                      <span className="bw-label-xs">{mon}</span>
                    </span>
                    <span className="flex-1 min-w-0 flex flex-col gap-1">
                      <span className="bw-h3 line-clamp-2 [overflow-wrap:anywhere]">{event.title}</span>
                      {(meta || feeText) && (
                        <span className="flex items-center gap-1.5 min-w-0 bw-body-sm">
                          {bandColor && <BandDot color={bandColor} size={8} />}
                          {meta && <span className="text-muted-foreground truncate">{meta}</span>}
                          {/* The amount is never cut: a long venue gives way (12-25: "Riverside Bandshell · $…"). */}
                          {feeText && <span className="text-muted-foreground shrink-0">{meta ? `· ${feeText}` : feeText}</span>}
                        </span>
                      )}
                    </span>
                    {pay && !isCancelledGig(event) ? (
                      <span className="flex items-center gap-1.5 shrink-0">
                        <StatusDot tone={sentOnly ? 'wait' : isPaid ? 'yes' : 'no'} />
                        <span className="bw-label-xs">{statusLabel}</span>
                      </span>
                    ) : statusLabel ? (
                      <span className="bw-label-xs text-muted-foreground shrink-0">{statusLabel}</span>
                    ) : null}
                  </motion.button>
                );
              })}
            </section>
          ))
        ) : (
          <Card className="items-center text-center py-10">
            <h2 className="bw-h3">{t('No past events found')}</h2>
            <p className="bw-body-sm text-muted-foreground max-w-[280px]">
              {activePayFilter === 'Paid'
                ? t('No paid gigs yet.')
                : activePayFilter === 'Unpaid'
                ? t('Every past gig is paid.')
                : t('No completed gigs or rehearsals recorded yet.')}
            </p>
          </Card>
        )}
      </div>
    </motion.div>
  );
};
