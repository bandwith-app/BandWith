import React, { useState, useMemo } from 'react';
import { leftScroll } from '@/app/nav/leftOpen';
import { motion } from 'motion/react';
import { StatusDot } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { EventData } from '@/app/components/dashboard/EventCard';
import { useT, dateName, intlLocale, localDecimal } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { Metric } from '@/app/components/bw';
import { ComingUpList, type ComingUpItem } from '@/app/components/home/ComingUpList';
import type { BandColor } from '@/lib/bandColor';
import { FilterRow } from '@/app/components/bw/FilterRow';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { currencySymbol, getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { isBillableEvent as isBillable, pastPayKinds, pastPayState, pastYearMoney } from '@/lib/pastPayment';
import { ALL_BANDS, matchesBandFilter, type BandFilter } from '@/lib/bandFilter';
import { paymentsKey, usePastReceived } from '@/app/hooks/usePastReceived';
import { isCancelledGig } from '@/lib/eventStatus';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { BwSheet, ScreenHeader } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { AlertCircle, CheckCircle, ChevronRight, Clock, MapPin, Wallet } from '@/app/components/icons';
import { StartColumn, useSideBySide } from '@/app/components/bw/StartPage';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { rehearsalCadence } from '@/app/components/event/format';
import { clockLabel } from '@/lib/clock';
import { isSkippedOccurrence } from '@/lib/recurrenceSkips';
import { normalizeDateStr, pastPage, type PastSeries } from '@/lib/pastSeries';
import { isOver } from '@/lib/upcomingList';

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
  /** Nothing is open over the list. */
  resting?: boolean;
  /** The event open beside the list (a series: the night). */
  openEvent?: Pick<EventData, 'eventId' | 'date'> | null;
}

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
  resting = false,
  openEvent,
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
      // Still on, past midnight or on its band's clock: not past, and nobody owes for it yet.
      if (!norm || norm >= todayStr || !isOver({ ...e, date: norm })) return false;
      // A night taken out of its series is its own row (U2), as on the Calendar.
      if (isSkippedOccurrence(e, norm)) return false;
      if (!isAdmin && ((e.status as string) === 'QUOTE' || (e.status as string) === 'QUOTED' || e.eventType === 'quote')) return false;
      return true;
    });
  }, [allEvents, todayStr, isAdmin]);

  const unread = !!loadFailed && rawPastEvents.length === 0;

  // Review L2: the deposit recorded as received (the overview's rule) and whether a payout sent to
  // the viewer was confirmed (My money's rule), for the gigs where it matters.
  const managesGig = (e: EventData) => (e.band_id ? (isAdminOfBand ? isAdminOfBand(e.band_id) : isAdmin) : true);
  const depositGigs = rawPastEvents
    .filter((e) => e.eventId && e.quoteId && e.paymentStatus !== 'paid' && (isBillable(e) || e.cancelled) && managesGig(e))
    .map((e) => ({ eventId: e.eventId as string, quoteId: e.quoteId as string }));
  const sentGigs = rawPastEvents.filter((e) => e.eventId && userPaidMap[e.eventId] === true && isBillable(e)).map((e) => e.eventId as string);
  // What came in this year, by the day it came in, for the bands the viewer manages (Analytics' "Money in").
  const managedBands = bands.filter((b) => matchesBandFilter(b.id, bandFilter) && (isAdminOfBand ? isAdminOfBand(b.id) : isAdmin)).map((b) => ({ id: b.id, currency: b.currency }));
  const { depositReceived, otherReceived, ownConfirmed, ownClosed, clientReceived } = usePastReceived(depositGigs, sentGigs, managedBands, currentYear, paymentsKey(allEvents.filter((e) => e.band_id && managesGig(e))));

  // Payment shown per gig: the client's payment where the viewer manages the
  // gig (band admin, own personal gig), else their own payout when known.
  // A member's payout sent but not confirmed yet is not paid to them (the
  // Received total's rule): its row, the filters and the count agree.
  const payStateOf = useMemo(() => {
    const manages = (e: EventData) => (e.band_id ? (isAdminOfBand ? isAdminOfBand(e.band_id) : isAdmin) : true);
    return (e: EventData) => {
      const pay = pastPayState(e, manages(e), userPaidMap);
      const sentOnly = pay?.kind === 'own' && pay.paid && !!e.eventId && ownConfirmed[e.eventId] === false;
      // Closed by an admin: they never said it arrived, and nobody owes it. Under neither filter.
      const closed = pay?.kind === 'own' && pay.paid && !!e.eventId && !!ownClosed[e.eventId];
      return pay ? { ...pay, paid: pay.paid && !sentOnly && !closed, sentOnly, closed } : null;
    };
  }, [isAdminOfBand, isAdmin, userPaidMap, ownConfirmed, ownClosed]);
  // Which payment the filter is about (none known: no filter).
  const payKinds = useMemo(() => pastPayKinds(rawPastEvents.map(payStateOf)), [rawPastEvents, payStateOf]);
  const activePayFilter: PayFilter = payKinds ? payFilter : 'All';

  const isUnpaid = (pay: ReturnType<typeof payStateOf>) => !!pay && !pay.paid && !pay.closed;
  const unpaidCount = useMemo(
    () => rawPastEvents.filter((e) => isUnpaid(payStateOf(e))).length,
    [rawPastEvents, payStateOf],
  );

  // Filtered past events (Figma: All / Paid / Unpaid)
  const filteredEvents = useMemo(() => {
    let result = [...rawPastEvents];
    if (activePayFilter === 'Paid') result = result.filter((e) => payStateOf(e)?.paid === true);
    if (activePayFilter === 'Unpaid') result = result.filter((e) => isUnpaid(payStateOf(e)));

    // Sort descending (most recent past first)
    result.sort((a, b) => {
      const dateA = normalizeDateStr(a.date) || '';
      const dateB = normalizeDateStr(b.date) || '';
      return dateB.localeCompare(dateA);
    });

    return result;
  }, [rawPastEvents, activePayFilter, payStateOf]);

  // The list (not the figures): each series once (U4). With a payment filter on, the rows it is about.
  const [nightsOf, setNightsOf] = useState<PastSeries<EventData> | null>(null);
  const listed = useMemo(() => {
    if (activePayFilter !== 'All') return filteredEvents.map((event) => ({ event, series: null as PastSeries<EventData> | null }));
    const { singles, series } = pastPage(allEvents, isAdmin, todayStr, new Date());
    return [...singles.map((event) => ({ event, series: null as PastSeries<EventData> | null })), ...series.map((s) => ({ event: s.nights[0], series: s }))]
      .sort((a, b) => b.event.date.localeCompare(a.event.date));
  }, [activePayFilter, filteredEvents, allEvents, isAdmin, todayStr]);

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
        otherReceivedAmount: e.eventId ? otherReceived[e.eventId] ?? null : null,
      })),
      {
        year: currentYear,
        manages: (e) => manages(e as EventData),
        ownFee: userFeeMap,
        ownPaid: userPaidMap,
        ownConfirmed,
        ownClosed,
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
    return { gigsCount, ...money, receivedText: short(money.received), toCollectText: short(money.toCollect), otherIn: others(money.otherReceived), otherDue: others(money.otherToCollect), closedText: [money.closed > 0 ? formatQuoteMoney(money.closed, sym(), intlLocale()) : '', others(money.otherClosed)].filter(Boolean).join(' · ') };
  }, [rawPastEvents, isAdmin, isAdminOfBand, userFeeMap, userPaidMap, currentYear, currencyCode, bands, depositReceived, otherReceived, ownConfirmed, ownClosed, clientReceived]);

  // Group the list by month (Figma: "NOVEMBER 2026" headings).
  const groups = useMemo(() => {
    const out: { key: string; label: string; events: typeof listed }[] = [];
    listed.forEach((entry) => {
      const event = entry.event;
      const norm = normalizeDateStr(event.date);
      const key = norm ? norm.slice(0, 7) : 'tbd';
      let label = t('Date TBD');
      if (norm) {
        const d = parseLocalDate(norm);
        if (!isNaN(d.getTime())) label = d.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' });
      }
      const last = out[out.length - 1];
      if (last && last.key === key) last.events.push(entry);
      else out.push({ key, label, events: [entry] });
    });
    return out;
  }, [listed, t]);

  // userFeeMap only holds the viewer's fee on gigs of bands they don't manage.
  const feeFor = (event: EventData) =>
    event.eventId && userFeeMap[event.eventId] != null ? userFeeMap[event.eventId] : parseFee(event.price);

  const payLabel = (pay: NonNullable<ReturnType<typeof payStateOf>>) =>
    pay.kind === 'client'
      ? (pay.paid ? t('Client paid') : t('Client unpaid'))
      : pay.sentOnly
      ? t('Sent, not received yet')
      : pay.closed
      ? t('Closed by the admin')
      : (pay.paid ? t('Received') : t('Owed', { context: 'payout' }));

  /** What is said of one event, in its row and on the right alike. */
  const saidOf = (event: EventData) => {
    const status = event.status?.toUpperCase();
    const isRehearsal = status === 'REHEARSAL';
    const isGig = status === 'CONFIRMED' || status === 'COMPLETED';
    const isQuote = status === 'QUOTED' || status === 'QUOTE';
    // Client payment (who manages the gig) or own payout (members).
    const pay = payStateOf(event);
    const statusLabel = isCancelledGig(event)
      ? t('CANCELED')
      : pay
      ? payLabel(pay)
      : isGig ? '' : isRehearsal ? t('Rehearsal') : isQuote ? t('Quote') : t('Draft');
    const fee = isGig ? feeFor(event) : 0;
    // Review L1: no currency saved: the gig's own band's, never the band on screen's.
    const feeText = fee > 0 ? shortEuro(fee, event.band_id ? event.currency || bands.find((b) => b.id === event.band_id)?.currency : null) : '';
    return { isRehearsal, isGig, isQuote, pay, statusLabel, feeText };
  };

  // Two columns, nothing opened yet: the latest one stands on the right (bw/StartPage.tsx).
  const latest = groups[0]?.events[0];
  const side = useSideBySide();
  const latestDate = latest && normalizeDateStr(latest.event.date);
  // (A series' row says how often and how many nights, nothing of one night's money.)
  const latestSaid = latest && !latest.series ? saidOf(latest.event) : null;
  const emptyWords = activePayFilter === 'Paid' ? t('No paid gigs yet.') : activePayFilter === 'Unpaid' ? t('Every past gig is paid.') : t('No completed gigs or rehearsals recorded yet.');
  const said = !side || !resting ? [] : unread ? [t('Couldn’t load your dates')] : latest ? [] : [t('No past events found')];

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      {...leftScroll('past', 'list')}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{
        overscrollBehaviorX: 'none',
        touchAction: 'pan-y',
      }}
    >
      <ScreenHeader sticky collapseTitle={t('Past Events')} onBack={onClose} title={t('Past Events')} actions={<AcademyHelpButton article="past-events" />} className="max-w-[732px] w-full mx-auto" />

      <div
        className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-[732px] w-full mx-auto"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 40px)' }}
      >
        {/* Metrics (Figma Metric: label, dot value, 4×12 meter) */}
        {/* As many as fit whole where the page is (a list column is narrow on a wide window): a meter is 120 px. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] gap-x-8 gap-y-6" data-testid="past-figures">
          {/* 186: only the money that came in counts as received; the rest is still to collect. One dot per 500. */}
          <Metric label={t('Received in {year}', { year: currentYear })} value={unread ? '—' : metrics.receivedText} fill={metrics.received / (48 * 500)} />
          {/* Review L8: earlier years' unpaid gigs too (on January 1, December's stay). */}
          <Metric label={t('Still to collect')} value={unread ? '—' : metrics.toCollectText} fill={metrics.toCollect / (48 * 500)} />
          {/* One dot per gig played */}
          <Metric label={t('Played in {year}', { year: currentYear })} value={unread ? '—' : metrics.gigsCount} fill={metrics.gigsCount / 48} />
        </div>
        {metrics.closedText && !unread && (
          <p className="-mt-2 bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="past-closed">
            {t('{amount} closed by the admin', { amount: metrics.closedText })}
          </p>
        )}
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
          <FilterRow
            label={t('Filter by payment')}
            choices={PAY_FILTERS.map((f) => ({
              key: f,
              label:
                f === 'All'
                  ? t('All')
                  : payKinds === 'client'
                  ? (f === 'Paid' ? t('Client paid') : t('Client unpaid'))
                  : payKinds === 'own'
                  ? (f === 'Paid' ? t('Received') : t('Not received yet'))
                  : (f === 'Paid' ? t('Paid') : t('Unpaid')),
              count: f === 'Unpaid' && unpaidCount > 0 ? unpaidCount : undefined,
            }))}
            value={activePayFilter}
            onPick={setPayFilter}
          />
        )}

        {/* Event rows grouped by month */}
        <SaidBeside.Provider value={said}>
        {unread ? (
          <LoadFailed message={t('Couldn’t load your dates')} onRetry={onRetry} />
        ) : groups.length > 0 ? (
          groups.map((group) => (
            <section key={group.key} className="flex flex-col gap-3">
              <h2 className="bw-label-md text-foreground">{group.label}</h2>
              <ComingUpList data-testid="past-events" bandNames items={group.events.map(({ event, series }): ComingUpItem => {
                const { isRehearsal, isGig, isQuote, pay, statusLabel, feeText } = saidOf(event);
                const isPaid = !!pay?.paid;
                // The member's own payout sent by the band but not confirmed yet: not received
                // (as "Received" above counts it, My money's rule), so not "Received" either.
                const sentOnly = !!pay?.sentOnly;
                const norm = normalizeDateStr(event.date);
                const isOpen = (e: EventData) => !!openEvent?.eventId && e.eventId === openEvent.eventId && normalizeDateStr(e.date) === normalizeDateStr(openEvent.date);
                // People in several bands: the band's mark and its name (lib/bandColor).
                const band = bands.length > 1 && event.band_id ? bands.find((b) => b.id === event.band_id) : undefined;
                const bandName = event.band_name || band?.name;

                if (series) {
                  const cadence = rehearsalCadence(true, series.row.recurrence_rule, series.row.date);
                  return {
                    key: `series-${series.row.id}`,
                    kind: isRehearsal ? 'rehearsal' : isGig ? 'gig' : 'past',
                    title: series.row.title,
                    band: band?.color && bandName ? { name: bandName, color: band.color } : undefined,
                    meta: [cadence, (series.nights.length === 1 ? t('1 night') : t('{count} nights', { count: series.nights.length, context: 'series' }))].join(' · '),
                    value: '',
                    date: norm ?? undefined,
                    open: series.nights.some(isOpen),
                    onOpen: () => setNightsOf(series),
                  };
                }

                return {
                  key: `${event.id}-${norm}`,
                  kind: isRehearsal ? 'rehearsal' : isQuote ? 'quote' : isGig ? 'gig' : 'past',
                  title: event.title,
                  // The mark needs a color; a band without one is still named.
                  band: band?.color && bandName ? { name: bandName, color: band.color } : undefined,
                  meta: [!band?.color && bands.length > 1 ? bandName : null, event.location?.split(',')[0] || event.clientName].filter(Boolean).join(' · '),
                  value: feeText,
                  date: norm ?? undefined,
                  note:
                    pay && !isCancelledGig(event) ? (
                      <>
                        <StatusDot tone={sentOnly || pay.closed ? 'wait' : isPaid ? 'yes' : 'no'} />
                        {statusLabel}
                      </>
                    ) : statusLabel ? (
                      <span className="text-muted-foreground">{statusLabel}</span>
                    ) : undefined,
                  open: isOpen(event),
                  onOpen: () => onEventClick(event),
                };
              })} />
            </section>
          ))
        ) : (
          <EmptyState title={t('No past events found')}>
            {emptyWords}
          </EmptyState>
        )}
        </SaidBeside.Provider>
      </div>
      {resting && (
        <StartColumn
          testId="past-start"
          {...(unread
            ? { title: t('Past Events'), children: <LoadFailed message={t('Couldn’t load your dates')} onRetry={onRetry} /> }
            : latest
            ? {
                title: latest.series ? latest.series.row.title : latest.event.title,
                date: latestDate || undefined,
                line: t('Your latest past date.'),
                rows: [
                  ...(latest.event.location ? [{ icon: <MapPin />, title: latest.event.location }] : []),
                  ...(latest.series ? [{ icon: <Clock />, title: [rehearsalCadence(true, latest.series.row.recurrence_rule, latest.series.row.date), (latest.series.nights.length === 1 ? t('1 night') : t('{count} nights', { count: latest.series.nights.length, context: 'series' }))].join(' · ') }] : []),
                  ...(latestSaid?.feeText ? [{ icon: <Wallet />, title: latestSaid.feeText }] : []),
                  ...(latestSaid?.statusLabel ? [{ icon: isCancelledGig(latest.event) ? <AlertCircle /> : <CheckCircle />, title: latestSaid.statusLabel }] : []),
                ],
                action: (
                  <PillButton size="main" onClick={() => (latest.series ? setNightsOf(latest.series) : onEventClick(latest.event))}>
                    {t('Open', { context: 'action' })}
                  </PillButton>
                ),
              }
            : { title: t('No past events found'), line: emptyWords })}
        />
      )}
      <PastNightsSheet series={nightsOf} onClose={() => setNightsOf(null)} onOpen={(night) => { setNightsOf(null); onEventClick(night); }} />
    </motion.div>
  );
};

/** A series' nights gone by, latest first: a few, the rest behind "Show more". */
const NIGHTS = 8;
const PastNightsSheet: React.FC<{ series: PastSeries<EventData> | null; onClose: () => void; onOpen: (night: EventData) => void }> = ({ series, onClose, onOpen }) => {
  const t = useT();
  const [all, setAll] = useState(false);
  const nights = series?.nights ?? [];
  return (
    <BwSheet open={!!series} onClose={() => { setAll(false); onClose(); }} title={series?.row.title ?? ''} tone="light" zIndex={110}>
      <div className="flex flex-col gap-2 pb-2" data-testid="past-nights">
        {(all ? nights : nights.slice(0, NIGHTS)).map((night) => (
          <button
            key={`${night.id}-${night.date}`}
            type="button"
            onClick={() => { setAll(false); onOpen(night); }}
            className="w-full min-h-12 flex items-center justify-between gap-3 rounded-[16px] bg-card px-4 py-3 text-left"
          >
            <span className="min-w-0 flex flex-col gap-0.5">
              <span className="bw-body-lg">
                {dateName(parseLocalDate(night.date), { weekday: 'short', month: 'short', day: 'numeric' })}
                {night.time && night.timeSet !== false ? ` · ${clockLabel(night.time) || night.time}` : ''}
              </span>
              {night.title !== series?.row.title && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{night.title}</span>}
            </span>
            <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        ))}
        {!all && nights.length > NIGHTS && (
          <PillButton size="md" variant="outline" onClick={() => setAll(true)}>{t('SHOW MORE')}</PillButton>
        )}
      </div>
    </BwSheet>
  );
};
