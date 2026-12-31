import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { motion } from 'motion/react';
import { Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, BarChart3, Calendar, ChevronRight, Download, TrendingUp, User, Users, Wallet } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useBand } from '@/lib/BandContext';
import { useDashboardData } from '@/app/hooks/useData';
import { DotText } from '@/app/components/bw';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { ScreenHeader, Card } from '@/app/components/bw/Screen';
import { currencySymbol, getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { supabase } from '@/lib/supabase';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { getEventMemberMoney } from '@/lib/services/eventMemberMoney';
import { toLocalDateString } from '@/lib/dates';
import { useT, dateName, intlLocale, localDecimal } from '@/lib/i18n';
import { revenueByType, type GigType, type RevenueEvent } from '@/lib/revenueByType';
import { useAuth } from '@/lib/AuthContext';
import { usePlan } from '@/lib/usePlan';
import { limitFor } from '@/lib/plans';
import { openPlanScreen } from '@/lib/planLimit';
import { analyticsWindowStart, inAnalyticsWindow, monthBeforeWindow, windowCutsInto } from '@/lib/analyticsWindow';
import { MemberStatsCard } from '@/app/components/dashboard/MemberStatsCard';
import { musiciansTotal } from '@/app/components/money/MoneyOverviewCards';
import { AnalyticsPayoutsCard, payoutsTotal, usePayoutsSheet, type PayoutPerson } from '@/app/components/dashboard/AnalyticsPayoutsCard';
import { usePayoutsStatus } from '@/app/hooks/usePayoutsDue';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { personName, personInitials } from '@/lib/personName';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { LedColumn, LED_ROWS, ledLit } from '@/app/components/dashboard/LedColumn';
import { useMoneyOverview } from '@/app/hooks/useMoneyOverview';
import { MyEarningsCard, useMyEarnings } from '@/app/components/money/MyEarningsCard';
import { MyMoneySheet } from '@/app/components/money/MyMoneySheet';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { InPageAction } from '@/app/components/bw/PageAction';
import { usePickBeside, useRestingId, useRestingTouch } from '@/lib/restingPane';
import { YearEndSheet } from '@/app/components/money/YearEndSheet';
import { PillButton } from '@/app/components/bw/Form';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { lastSyncedAt } from '@/lib/lastSynced';
import { canAsk, useAskClient } from '@/app/components/money/useAskClient';
import { ClientsOweCard, owingTotal, MoneyCard, MoneyHead, MoneyTilesCard, OnItsPage, ReadCard, WasBeside, ProfitPerGigCard, overviewMoney, yearLine } from '@/app/components/money/MoneyOverviewCards';
import { anyCents } from '@/lib/moneyTogether';
import { moneyWithCents } from '@/lib/gigExpenses';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';

/** What Money's list opens beside it, on two columns. */
/** Each part's card in one column, by its testId, an admin's and a member's (My money and Money flow stand over the page by themselves). */
/** Six months in one row: at a large text their names keep to their room ("JUINJUIL"). */
const MONTH = { 'data-held-size': '', style: { '--held-size': '12.5px' } as React.CSSProperties };
const CARD_OF: Partial<Record<MoneyPart, string[]>> = { owing: ['money-owing'], payouts: ['money-payouts'], year: ['money-overview', 'money-year'], months: ['money-cash-chart', 'money-booked-chart'], profit: ['money-profit'], types: ['money-by-type'], musicians: ['money-musicians', 'money-members'], exports: ['money-exports'] };

export type MoneyPart = 'owing' | 'payouts' | 'mine' | 'year' | 'months' | 'flow' | 'profit' | 'types' | 'musicians' | 'exports';

interface AnalyticsViewProps {
  onClose: () => void;
  /**
   * The dashboard stats Home already shows. When passed, Analytics reads the
   * same numbers instead of re-querying, so the two screens can't disagree.
   */
  dashboardData?: ReturnType<typeof useDashboardData>['data'];
  isAdmin?: boolean;
  /**
   * Two columns (Figma "Analytics → Calendar"): tapping a month bar opens that
   * month in the calendar. When passed, the bars are buttons; the value is "YYYY-MM".
   */
  onSelectMonth?: (yyyyMm: string) => void;
  /** Opens a gig (178): a client who owes, a profit row. */
  onOpenEvent?: (eventId: string) => void;
  /** A payout a musician says has not arrived: its gig, on Fee & payouts. */
  onOpenPayouts?: (eventId: string) => void;
  /** Money flow, where income and expenses are typed: the same money in and out. */
  onOpenMoneyFlow?: () => void;
  /**
   * Two columns (admins): Money flow is picked in the list, or no more. The app draws it, the same one on every
   * shape: what is typed in it stays when the tablet is turned or the Duo folded.
   */
  onFlow?: (beside: boolean) => void;
  /** Two columns: the part asked for (Money flow, from a notice). A new object asks again. */
  ask?: { part: MoneyPart } | null;
  /** It was shown: it doesn't ask again. */
  onAsked?: () => void;
  /** Pricing → Payment, from the balance sheet's "Set up payments", as on the gig (178); `afterClose` reopens the sheet (183). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
  /**
   * 179 review M2: how the read behind `dashboardData` went. `failed`: the gigs list did not
   * load; `stale`: an older copy (from the device) is what is shown. Analytics' own read says
   * the same when `dashboardData` is not handed in.
   */
  dashboardLoad?: { failed: boolean; stale?: boolean; retry: () => void };
}

/** Months shown in the breakdown, oldest first, current month last. */
const MONTH_SPAN = 6;
/** Dots in a "revenue by type" bar: one per 5% of the year's revenue. */
const SHARE_DOTS = 20;

const ShareBar: React.FC<{ share: number; top: boolean; index: number }> = ({ share, top, index }) => {
  const lit = share > 0 ? Math.max(1, Math.round(share * SHARE_DOTS)) : 0;
  return (
    <span className="flex gap-1 min-w-0" aria-hidden>
      {Array.from({ length: SHARE_DOTS }).map((_, i) => {
        const on = i < lit;
        return (
          <span
            key={`${i}-${on ? 'on' : 'off'}`}
            className={cn('w-1.5 h-1.5 shrink-0 rounded-full', on && 'bw-dot-rise')}
            style={{
              backgroundColor: on ? (top ? 'var(--accent-ink)' : 'var(--dot-on)') : 'var(--dot-off)',
              ['--d' as string]: `${300 + index * 60 + i * 15}ms`,
            }}
          />
        );
      })}
    </span>
  );
};

/** A row of "More tools" that opens something else: its name, what it is for, a chevron. */
const ToolRow: React.FC<{ title: string; line: string; onOpen: () => void; testId?: string }> = ({ title, line, onOpen, testId }) => (
  <section data-testid={testId}>
    <button
      type="button"
      onClick={onOpen}
      className="w-full min-h-[64px] px-4 py-3 flex items-center gap-3 text-left cursor-pointer rounded-[24px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
    >
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className={ROW_TITLE}>{title}</span>
        <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{line}</span>
      </span>
      <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  </section>
);

export const StatCard: React.FC<{ label: string; value: string | number; accent?: boolean; delay: number; inside?: boolean }> = ({ label, value, accent, delay, inside }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay }}
    className={cn(
      'flex-1 min-w-0 flex flex-col gap-1 px-4 py-3 rounded-[24px]',
      accent ? 'bg-accent text-accent-foreground' : inside ? 'bg-background/60 dark:bg-black/25' : 'bg-card text-card-foreground',
    )}
  >
    {/* Two lines on a narrow screen (closed Duo), between words: "Total events", never "TOTAL EVE…". */}
    <span className="bw-label-sm break-normal [text-wrap:balance]">{label}</span>
    {/* Inside the money card they are facts: the page's one number in dots is what clients owe. */}
    {inside ? <span className="bw-num">{value}</span> : <DotText text={value} size={24} label={`${label}: ${value}`} />}
  </motion.div>
);

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ onClose, dashboardData: sharedData, isAdmin = true, onSelectMonth, onOpenEvent, onOpenPayouts, onOpenMoneyFlow, onFlow, ask, onAsked, onOpenBandSettings, dashboardLoad }) => {
  const { code: currencyCode } = useCurrency(); // re-render money labels when the band currency changes
  const t = useT();
  const { selectedBand } = useBand();
  const { user } = useAuth();
  // Skip the query when Home's numbers were handed in.
  const { data: fetchedData, loading: fetching, error: fetchError, refetch: refetchDashboard } = useDashboardData(sharedData ? null : selectedBand?.id || null);
  const dashboardData = sharedData ?? fetchedData;
  const loading = !sharedData && fetching;
  // 179 review M2: figures that did not load are not $0 / 0. With an older copy on screen,
  // it says it is one; with none, "Couldn't load your numbers" takes their place.
  const dash = sharedData
    ? dashboardLoad
    : { failed: !!fetchError, stale: !!(fetchedData?.eventStats || fetchedData?.memberStats), retry: () => void refetchDashboard() };
  const dashFailed = !!dash?.failed && !dash.stale;
  const dashStale = !!dash?.failed && !!dash.stale;

  // Whole amounts (sums of fees in cents add float noise: 350.29999…).
  const money = (v: number) => `${sym()}${Math.round(v).toLocaleString(intlLocale())}`;
  const fmt = (v: number) => (v >= 1000 ? `${sym()}${localDecimal((v / 1000).toFixed(1))}k` : money(v));

  // Members can't read the band's gig fees: they see what they earned.
  const totalRevenue = (isAdmin ? dashboardData?.eventStats?.totalRevenue : dashboardData?.memberStats?.totalEarned) || 0;
  const totalEvents = dashboardData?.eventStats?.totalEvents || 0;
  const confirmed = dashboardData?.eventStats?.confirmedEvents || 0;
  const upcoming = dashboardData?.eventStats?.upcomingEvents || 0;
  // Same source as Home: band-wide change for admins, the member's own otherwise.
  const change = (isAdmin ? dashboardData?.eventStats?.revenueChange : dashboardData?.memberStats?.revenueChange) || 0;
  const changeLabel = change !== 0 ? `${change > 0 ? '+' : ''}${change.toFixed(0)}%` : '--';
  // Review M3 (180): money on gigs in other currencies than the band's is never in the total
  // above (as in the bars): it is shown apart, each in its own currency.
  const otherTotal = Object.entries(
    ((isAdmin ? dashboardData?.eventStats?.otherRevenue : (dashboardData?.memberStats as { otherEarned?: Record<string, number> } | undefined)?.otherEarned) || {}) as Record<string, number>,
  )
    .filter(([, v]) => Number(v) > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, v]) => formatQuoteMoney(Number(v), currencySymbol(code), intlLocale()))
    .join(' · ');
  const otherTotalNote = otherTotal ? (
    <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="analytics-total-other">
      {t('Also on gigs in other currencies: {amounts}', { amounts: otherTotal })}
    </p>
  ) : null;

  const now = new Date();

  // Real confirmed-gig fees per month for the last MONTH_SPAN months.
  const [monthlyFees, setMonthlyFees] = useState<number[] | null>(null);
  // This year's booked gigs (admins only: fees come from bw_event_private).
  const [yearGigs, setYearGigs] = useState<RevenueEvent[] | null>(null);
  // The other currencies of this year's booked gigs left out of the by-type card (review L4).
  const [leftOut, setLeftOut] = useState<string[]>([]);
  // 179: the gigs or their fees did not load. Never shown as zero or "No booked gigs".
  const [feesFailed, setFeesFailed] = useState(false);
  const [feesTick, setFeesTick] = useState(0);
  const retryFees = () => {
    setFeesFailed(false);
    setMonthlyFees(null);
    setYearGigs(null);
    setFeesTick((n) => n + 1);
  };
  const bandId = selectedBand?.id;
  const userId = user?.id;
  // Paid plans (§4.3): a plan with `analytics_days` shows that many days back.
  const plan = usePlan(bandId ? String(bandId) : null);
  const windowStart = analyticsWindowStart(plan, now);
  const windowDays = limitFor(plan, 'analytics_days');
  useEffect(() => {
    if (!bandId) return;
    let cancelled = false;
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth() - (MONTH_SPAN - 1), 1);
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const yearStart = new Date(today.getFullYear(), 0, 1);
    const yearEnd = new Date(today.getFullYear(), 11, 31);
    const yearPrefix = `${today.getFullYear()}-`;
    const failFees = () => {
      setFeesFailed(true);
      setMonthlyFees(null);
      setYearGigs(null);
      setLeftOut([]);
    };
    supabase
      .from('events')
      .select('id, event_date, status, event_type, currency')
      .eq('band_id', bandId)
      .gte('event_date', toLocalDateString(start < yearStart ? start : yearStart))
      .lte('event_date', toLocalDateString(yearEnd))
      .then(async ({ data: rows, error }) => {
        try {
          // Gig fees from bw_event_private (078): admins only. A member's
          // months show their own fee (bw_event_member_money, 071).
          type Row = { id: string; event_date: string; status: string; event_type: string; currency?: string | null };
          // 180: a gig saved in another currency than the band's is never summed with its money.
          const otherCurrency = (c?: string | null) => /^[A-Za-z]{3}$/.test(String(c ?? '').trim()) && String(c).trim().toUpperCase() !== currencyCode;
          const shown = ((rows || []) as Row[]).filter((r) => inAnalyticsWindow(r.event_date, windowStart));
          const list = shown.filter((r) => !otherCurrency(r.currency));
          const booked = (r: Row) => r.event_type !== 'rehearsal' && (r.status === 'confirmed' || r.status === 'completed');
          const away = [...new Set(shown.filter((r) => otherCurrency(r.currency) && booked(r) && r.event_date?.startsWith(yearPrefix)).map((r) => String(r.currency).trim().toUpperCase()))].sort();
          const ids = list.map((r) => r.id);
          let feeOf = new Map<string, number | null>();
          let feeError: unknown = null;
          if (!error && isAdmin) {
            const { data: priv, error: privError } = await getEventPrivate(ids);
            feeError = privError;
            feeOf = new Map(priv.map((p) => [p.event_id, p.private.fee as number | null]));
          } else if (!error && userId) {
            const { data: own, error: ownError } = await getEventMemberMoney(ids);
            feeError = ownError;
            feeOf = new Map(own.filter((m) => m.user_id === userId).map((m) => [m.event_id, m.fee]));
          }
          const data = list.map((r) => ({ ...r, fee: feeOf.get(r.id) ?? null }));
          if (cancelled) return;
          // 179: a read that failed is "Couldn’t load", not a year of $0 and empty bars.
          if (error || feeError) {
            failFees();
            return;
          }
          setFeesFailed(false);
          const sums = Array<number>(MONTH_SPAN).fill(0);
          if (!error) {
            for (const e of (data || []) as { fee: number | null; event_date: string; status: string; event_type: string }[]) {
              if (e.event_type === 'rehearsal' || !(e.status === 'confirmed' || e.status === 'completed')) continue;
              const [y, m] = e.event_date.split('-').map(Number);
              const idx = (y - start.getFullYear()) * 12 + (m - 1 - start.getMonth());
              if (idx >= 0 && idx < MONTH_SPAN) sums[idx] += Number(e.fee) || 0;
            }
          }
          setMonthlyFees(sums);
          setYearGigs(error ? [] : data.filter((e) => e.event_date?.startsWith(yearPrefix)));
          setLeftOut(error ? [] : away);
        } catch {
          // Review L8: a read that threw is a failed read, not a screen left loading.
          if (!cancelled) failFees();
        }
      }, () => {
        if (!cancelled) failFees();
      });
    return () => {
      cancelled = true;
    };
  }, [bandId, isAdmin, userId, windowStart, currencyCode, feesTick]);

  // Plan F6: the money overview (admins only; bw_money_overview refuses anyone
  // else). Before migration 212 (`missing`) the older cards below stay.
  const mo = useMoneyOverview(isAdmin && bandId ? String(bandId) : null, windowStart);
  const [exportsOpen, setExportsOpen] = useState(false);
  const overview = isAdmin ? mo.overview : null;

  // Payouts still due after a show (admins only; Figma "Phone · Next / Analytics").
  const { due: payoutsRaw, awaiting, failed: payoutsFailed } = usePayoutsStatus(isAdmin ? bandId : null, user?.id, isAdmin);
  // Sent, and the musician says it hasn't arrived: it waits for an admin like a payout still to send.
  const notArrived = isAdmin ? awaiting.filter((a) => a.flaggedAt) : [];
  const payoutGigs = isAdmin ? payoutsRaw ?? [] : [];
  const bandMembers = (selectedBand as { members?: { user_id?: string; instrument?: string; profile?: Parameters<typeof personName>[0] }[] } | null)?.members;
  const payoutPeople = useMemo(() => {
    const map: Record<string, PayoutPerson> = {};
    for (const m of bandMembers || []) {
      if (!m.user_id) continue;
      map[m.user_id] = { name: personName(m.profile), initials: personInitials(m.profile), instrument: m.instrument || null };
    }
    return map;
  }, [bandMembers]);

  // Two columns (tablet on its side, computer, the open Duo): the parts of the page are the list, and the one
  // picked stands beside it, as on every other page of the band. Never one centred block (owner, Dec 30).
  const shell = useHubShell();
  const two = shell === 'rail' || shell === 'book';
  const laptop = useLaptopPose();
  // 2.0, one column: what is owed first; the rest folds under "More tools".
  const fold = !!overview && !two && !laptop;

  const fees = monthlyFees ?? Array<number>(MONTH_SPAN).fill(0);
  const maxFee = Math.max(0, ...fees);
  const monthly = fees.map((fee, i) => {
    const offset = MONTH_SPAN - 1 - i;
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const lit = fee > 0 && maxFee > 0 ? Math.max(1, Math.round((fee / maxFee) * LED_ROWS)) : 0;
    return {
      month: dateName(d, { month: 'short' }).toUpperCase(),
      yyyyMm: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      longLabel: d.toLocaleDateString(intlLocale(), { month: 'long', year: 'numeric' }),
      fee,
      lit,
      current: offset === 0,
      locked: monthBeforeWindow(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, windowStart),
    };
  });
  // Plan F6: the same six months on cash basis, money in and money out by the
  // day it was recorded (admins with the overview).
  const cashMax = Math.max(0, ...mo.cash.flatMap((m) => [m.in, m.out]));
  const flow = overview ? mo.flow : null;
  const cash = flow
    ? mo.cash.map((m, i) => ({ ...monthly[i], in: m.in, out: m.out, litIn: ledLit(m.in, cashMax), litOut: ledLit(m.out, cashMax) }))
    : null;
  const firstShown = (() => {
    const first = new Date(now.getFullYear(), now.getMonth() - (MONTH_SPAN - 1), 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const d = first < yearStart ? first : yearStart;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  })();
  const windowNote =
    windowStart && windowDays !== null && windowCutsInto(firstShown, windowStart) ? (
      <p data-testid="analytics-window" className="bw-body-sm text-muted-foreground">
        {t('Your plan shows the last {days} days. Older history is on Pro.', { days: windowDays })}
        {/* No dead end (owner 12-13): the admin's way to the plan; members only read. */}
        {isAdmin && (
          <>
            {' '}
            <PillButton size="sm" variant="outline" fullWidth={false} className="mt-2" data-testid="analytics-window-plan" onClick={openPlanScreen}>
              {t('See your plan')}
            </PillButton>
          </>
        )}
      </p>
    ) : null;

  const byType = revenueByType(yearGigs ?? []);
  const typeLabels: Record<GigType, string> = {
    wedding: t('Wedding'),
    corporate: t('Corporate'),
    private: t('Private party'),
    festival: t('Festival'),
    club: t('Club'),
    pub: t('Pub'),
    gig: t('Gig'),
    other: t('Other'),
  };
  const gigsText = (n: number) => (n === 1 ? t('{count} gig', { count: n }) : t('{count} gigs', { count: n }));

  const byTypeCard = isAdmin ? (
    <MoneyCard
      title={t('Revenue by event type')}
      // Folded, a read that failed is said on the row, never behind it.
      side={fold && feesFailed ? t('Couldn’t load your numbers') : fold && byType.rows.length > 0 ? `${typeLabels[byType.rows[0].type]} ${Math.round(byType.rows[0].share * 100)}%` : now.getFullYear()}
      fold={fold}
      testId="money-by-type"
    >
      {feesFailed ? (
        <LoadFailed compact message={t('Couldn’t load your numbers')} noSignal={t('Not loaded')} onRetry={retryFees} />
      ) : yearGigs === null && bandId ? (
        <SkeletonRows look="plain" count={3} label={t('Loading your numbers')} />
      ) : byType.rows.length === 0 ? (
        <EmptyState bare>{t('No booked gigs this year yet.')}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {byType.rows.map((row, i) => (
            <motion.li
              key={row.type}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.05 }}
              className="flex flex-col gap-2"
              aria-label={`${typeLabels[row.type]}: ${money(row.total)}, ${gigsText(row.count)}, ${Math.round(row.share * 100)}%`}
            >
              <div data-large-stack className="flex items-baseline justify-between gap-3 min-w-0" aria-hidden>
                <span className="flex items-baseline gap-2 min-w-0">
                  <span className="bw-label-md [overflow-wrap:anywhere]">{typeLabels[row.type]}</span>
                  <span className="bw-body-sm text-muted-foreground shrink-0">{gigsText(row.count)}</span>
                </span>
                <span className="bw-label-md shrink-0 tabular-nums">{money(row.total)}</span>
              </div>
              <div className="flex items-center gap-3" aria-hidden>
                <ShareBar share={row.share} top={i === 0 && row.total > 0} index={i} />
                <span className="bw-label-sm text-muted-foreground tabular-nums ml-auto shrink-0">
                  {Math.round(row.share * 100)}%
                </span>
              </div>
            </motion.li>
          ))}
        </ul>
      )}
      {leftOut.length > 0 && (
        <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]" data-testid="by-type-left-out">
          {t('Gigs in {currencies} are not counted here.', { currencies: leftOut.join(', ') })}
        </p>
      )}
    </MoneyCard>
  ) : null;

  // The sheets of the cards are held here: a card changes place as the tablet is turned, what is typed stays.
  const payoutsSheet = usePayoutsSheet(payoutGigs, payoutPeople);
  const askClient = useAskClient({ bandId: String(bandId ?? ''), bandName: selectedBand?.name || '', wayBack: 'owing', onChanged: mo.reload, onOpenEvent, onOpenBandSettings });
  const payoutsCard =
    payoutGigs.length > 0 || notArrived.length > 0 ? (
      <AnalyticsPayoutsCard gigs={payoutGigs} notArrived={notArrived} onOpenPayouts={onOpenPayouts ?? onOpenEvent} people={payoutPeople} page={payoutsSheet} leads={!overview?.owing.length} first={!overview?.owing.some(canAsk)} />
    ) : isAdmin && payoutsRaw && bandId ? (
      <section className="flex flex-col gap-3" data-testid="money-payouts" aria-label={t('You owe musicians')}>
        <MoneyHead title={t('You owe musicians')} />
        <EmptyState>{t('Nothing to send for the gigs you played.')}</EmptyState>
      </section>
    ) : null;

  // Plan F6 (admins): profit per gig, clients who owe, the musicians' year totals.
  const profitCard = overview ? <ProfitPerGigCard gigs={overview.gigs} year={overview.year} onOpenEvent={onOpenEvent} fold={fold} /> : null;
  const owingCard =
    overview && bandId ? (
      <ClientsOweCard
        owing={overview.owing}
        unsettled={overview.unsettled}
        bare={laptop && overview.owing.length > 0}
        bandId={String(bandId)}
        bandName={selectedBand?.name || ''}
        onChanged={mo.reload}
        onOpenEvent={onOpenEvent}
        onOpenBandSettings={onOpenBandSettings}
        onAsk={askClient.ask}
      />
    ) : null;
  // Plan F7 (admins): CSV exports and the year-end pack, in their own sheet.
  const exportsCard =
    overview && bandId && fold ? (
      <ToolRow title={t('Exports & year-end')} line={t('CSV files to keep or send to your accountant')} onOpen={() => setExportsOpen(true)} testId="money-exports" />
    ) : overview && bandId ? (
      <Card className="p-5 gap-3" data-testid="money-exports">
        <h2 className="bw-label-md">{t('Exports & year-end')}</h2>
        <p className="bw-body-sm text-muted-foreground">
          {t('Income, expenses and payouts as CSV by payment date, and the year’s totals per musician.')}
        </p>
        <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" icon={<Download className="w-4 h-4" />} onClick={() => setExportsOpen(true)}>
          {t('Open exports')}
        </PillButton>
      </Card>
    ) : null;

  const overline = [selectedBand?.name, now.getFullYear()].filter(Boolean).join(' · ');
  // 179: the money overview did not load. Its place says so, with Try again: never its cards
  // gone without a word, nor the older "Total revenue" as if nothing had happened.
  const moFailed = isAdmin && mo.status === 'error';
  const [mineRetry, setMineRetry] = useState(0);
  const mine = useMyEarnings({ bandId: bandId ? String(bandId) : '', userId: userId ?? '', today: toLocalDateString(now), retry: mineRetry });
  // Nothing of the band's money loaded: said once, and one Try again reads it all.
  const allFailed = moFailed && !overview && dashFailed && feesFailed;
  const retryAll = () => {
    mo.reload();
    if (!allFailed) return;
    dash?.retry();
    retryFees();
    setMineRetry((n) => n + 1);
  };
  // 179 review M2: the dashboard's figures (gigs counted, revenue) that did not load.
  const dashFailedNote = dashFailed && dash ? <LoadFailed compact message={t('Couldn’t load your numbers')} noSignal={t('Not loaded')} onRetry={dash.retry} /> : null;
  const dashStaleNote = dashStale && dash ? <StaleCopyNote savedAt={lastSyncedAt()} onRetry={dash.retry} /> : null;
  // Revenue change (Figma: inverse card, 32pt dot value, lime chart icon); not a "--" for a read that failed.
  const changeCard = dashFailed ? null : (
    <div className={cn('flex items-center gap-3 rounded-[24px]', overview ? 'px-4 py-3 bg-background/60 dark:bg-black/25' : 'px-5 py-4 bg-surface-inverse text-surface-inverse-foreground')}>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-label-sm">{isAdmin ? t('Revenue vs previous period') : t('Your pay vs previous period')}</span>
        {overview ? <span className="bw-num">{changeLabel}</span> : <DotText text={changeLabel} size={32} label={t('Revenue change: {value}', { value: changeLabel })} />}
      </div>
      {!overview && <BarChart3 className="w-7 h-7 shrink-0 text-accent" aria-hidden />}
    </div>
  );
  // Plan F6: the money overview takes the place of "Total revenue". 2.0: one card, "This year",
  // with its gigs and its change from before inside.
  const yearFacts = (
    <>
      {dashFailedNote ?? (
        <div data-large-stack className="flex gap-2">
          <StatCard inside={!!overview} label={t('Total events')} value={totalEvents} delay={0.1} />
          <StatCard inside={!!overview} label={t('Confirmed', { context: 'count' })} value={confirmed} delay={0.15} />
          <StatCard inside={!!overview} label={t('Upcoming')} value={upcoming} delay={0.2} />
        </div>
      )}
      {overview && changeCard}
    </>
  );
  /** The Duo as a laptop: the year's six numbers fill the upright half, under what clients owe. */
  const tilesUp = laptop && !!overview && !!bandId;
  const headline = overview || moFailed ? (
    <div className="flex flex-col gap-2">
      {/* Three across only on the Duo as a laptop (full width); a column of the iPad layout fits two. */}
      {overview ? (
        <div className={fold ? 'rounded-[24px] bg-card text-card-foreground' : 'contents'}>
          {tilesUp ? <Card className="p-5 gap-4">{yearFacts}</Card> : <MoneyTilesCard overview={overview} threeAcross={laptop} fold={fold}>{yearFacts}</MoneyTilesCard>}
        </div>
      ) : (
        <>
          <LoadFailed
            message={t('Couldn’t load the money overview')}
            onRetry={retryAll}
            retrying={mo.retrying}
          />
          {!allFailed && yearFacts}
        </>
      )}
      {/* Review L9: a reload that failed under the numbers on screen. */}
      {overview && mo.stale && <StaleCopyNote savedAt={mo.loadedAt} onRetry={mo.reload} />}
      {dashStaleNote}
    </div>
  ) : dashFailedNote ? (
    <div className="flex flex-col gap-2">{dashFailedNote}</div>
  ) : (
    <div className="flex flex-col gap-2" data-testid="money-year">
      <div data-large-stack className="flex gap-2">
        <StatCard label={isAdmin ? t('Total revenue') : t('Total earned')} value={fmt(totalRevenue)} accent delay={0.05} />
        <StatCard label={t('Total events')} value={totalEvents} delay={0.1} />
      </div>
      <div data-large-stack className="flex gap-2">
        <StatCard label={t('Confirmed', { context: 'count' })} value={confirmed} delay={0.15} />
        <StatCard label={t('Upcoming')} value={upcoming} delay={0.2} />
      </div>
      {otherTotalNote}
      {dashStaleNote}
    </div>
  );

  // Monthly breakdown: booked fees by gig date (members, and admins before 212).
  const bookedMonthCard = (
    <Card className="p-5 gap-4" data-testid="money-booked-chart">
      {!two && <h2 className="bw-label-md">{t('Monthly breakdown')}</h2>}
      {feesFailed ? (
        <LoadFailed compact message={t('Couldn’t load your numbers')} noSignal={t('Not loaded')} onRetry={retryFees} />
      ) : monthlyFees === null && bandId ? (
        // Review L7: the months still loading are not $0 bars. No band: nothing
        // will load, so the empty chart shows (it spun forever).
        <SkeletonRows look="plain" count={2} label={t('Loading your numbers')} />
      ) : (
      <div
        className="flex items-end justify-between"
        {...(onSelectMonth
          ? { role: 'group', 'aria-label': t('Monthly revenue, last six months. Choose a month to open it in the calendar.') }
          : { role: 'img', 'aria-label': t('Monthly revenue, last six months: {months}', { months: monthly.map((x) => `${x.month} ${money(x.fee)}`).join(', ') }) })}
      >
        {monthly.map(({ month, yyyyMm, longLabel, fee, lit, current, locked }, i) => {
          const bar = (
            <span className={cn('contents', locked && '[&>*]:opacity-30')}>
              <span className="flex gap-1">
                <LedColumn lit={lit} current={current} index={i * 2} />
                <LedColumn lit={lit} current={current} index={i * 2 + 1} />
              </span>
              <span className={cn('bw-label-sm', current ? 'text-foreground' : 'text-muted-foreground')} {...MONTH}>{month}</span>
            </span>
          );
          const motionProps = {
            initial: { opacity: 0, y: 6 },
            animate: { opacity: 1, y: 0 },
            transition: { delay: 0.25 + i * 0.04 },
            title: `${month}: ${money(fee)}`,
          };
          return onSelectMonth ? (
            <motion.button
              key={yyyyMm}
              type="button"
              {...motionProps}
              onClick={() => onSelectMonth(yyyyMm)}
              aria-label={t('{label}: {amount}. Open in calendar', { label: longLabel, amount: money(fee) })}
              className="flex flex-col items-center gap-2 rounded-[12px] p-1 -m-1 cursor-pointer active:scale-[0.97] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              {bar}
            </motion.button>
          ) : (
            <motion.div key={yyyyMm} {...motionProps} className="flex flex-col items-center gap-2">
              {bar}
            </motion.div>
          );
        })}
      </div>
      )}
      {/* Review M2: never under a breakdown that did not load, nor from a read that failed. */}
      {!feesFailed && !dashFailed && (
        <div className="flex items-center justify-between gap-3">
          <span className="bw-body-lg text-muted-foreground">{t('Total earnings {year}', { year: now.getFullYear() })}</span>
          <span className="bw-label-md shrink-0">{money(totalRevenue)}</span>
        </div>
      )}
      {/* Review L7: without the overview the headline already says it, under its total; once is enough
          (an overview that did not load has no total there: said here). */}
      {!feesFailed && !dashFailed && (overview || moFailed) ? otherTotalNote : null}
      {!two && windowNote}
    </Card>
  );

  // Plan F6: the same six months on cash basis (admins).
  // F2: in, out and left add up as they read.
  const flowCents = !!flow && anyCents([flow.in, flow.out, flow.left]);
  const flowMoney = (v: number) => overviewMoney(v, null, flowCents);
  const cashMonthCard =
    cash && flow ? (
      <MoneyCard
        title={t('Money in and out')}
        side={fold ? t('{in} in · {out} out', { in: flowMoney(flow.in), out: flowMoney(flow.out) }) : t('By payment date')}
        fold={fold}
        testId="money-cash-chart"
      >
        <div
          className="flex items-end justify-between"
          {...(onSelectMonth
            ? { role: 'group', 'aria-label': t('Money in and out, last six months. Choose a month to open it in the calendar.') }
            : {
                role: 'img',
                'aria-label': t('Money in and out, last six months: {months}', {
                  months: cash.map((x) => t('{month} in {in}, out {out}', { month: x.month, in: overviewMoney(x.in), out: overviewMoney(x.out) })).join('; '),
                }),
              })}
        >
          {cash.map((x, i) => {
            const bar = (
              <span className={cn('contents', x.locked && '[&>*]:opacity-30')}>
                <span className="flex gap-1">
                  <LedColumn lit={x.litIn} current={x.current} index={i * 2} />
                  <LedColumn lit={x.litOut} current={x.current} index={i * 2 + 1} soft />
                </span>
                <span className={cn('bw-label-sm', x.current ? 'text-foreground' : 'text-muted-foreground')} {...MONTH}>{x.month}</span>
              </span>
            );
            const label = t('{month} in {in}, out {out}', { month: x.longLabel, in: overviewMoney(x.in), out: overviewMoney(x.out) });
            const motionProps = {
              initial: { opacity: 0, y: 6 },
              animate: { opacity: 1, y: 0 },
              transition: { delay: 0.25 + i * 0.04 },
              title: label,
            };
            return onSelectMonth ? (
              <motion.button
                key={x.yyyyMm}
                type="button"
                {...motionProps}
                onClick={() => onSelectMonth(x.yyyyMm)}
                aria-label={t('{label}. Open in calendar', { label })}
                className="flex flex-col items-center gap-2 rounded-[12px] p-1 -m-1 cursor-pointer active:scale-[0.97] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                {bar}
              </motion.button>
            ) : (
              <motion.div key={x.yyyyMm} {...motionProps} className="flex flex-col items-center gap-2" data-testid="money-cash-month" data-in={x.in} data-out={x.out}>
                {bar}
              </motion.div>
            );
          })}
        </div>
        <dl className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 bw-body-md text-muted-foreground min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: 'var(--dot-on)' }} aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{t('Money in {year}', { year: flow.year })}</span>
            </dt>
            <dd className="bw-label-md shrink-0 tabular-nums">{flowMoney(flow.in)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 bw-body-md text-muted-foreground min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: 'color-mix(in srgb, var(--dot-on) 45%, var(--dot-off))' }} aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">{t('Money out {year}', { year: flow.year })}</span>
            </dt>
            <dd className="bw-label-md shrink-0 tabular-nums">{flowMoney(flow.out)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="bw-body-md text-muted-foreground min-w-0 [overflow-wrap:anywhere] pl-[18px]">{t('Left', { context: 'money' })}</dt>
            <dd className="bw-label-md shrink-0 tabular-nums">{flowMoney(flow.left)}</dd>
          </div>
        </dl>
        <p className="bw-body-sm text-muted-foreground">
          {[
            t('By the day the money moved: client payments and other income in, musicians and expenses out.'),
            flow.sent > 0 ? t('Money out includes {amount} sent to musicians and not received yet.', { amount: flowMoney(flow.sent) }) : null,
            flow.approx ? t('Payments with no day recorded are on the gig’s date.') : null,
            flow.check.length > 0 ? t('Some entries may be counted twice: check them in Money flow.') : null,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
        {/* On two columns it is the row under this one. */}
        {onOpenMoneyFlow && !two && (
          <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" onClick={onOpenMoneyFlow}>
            {t('Open Money flow')}
          </PillButton>
        )}
        {!fold && !two && windowNote}
      </MoneyCard>
    ) : null;
  const monthCard = cashMonthCard ?? bookedMonthCard;

  // The viewer's own: what they are owed and what they earned (2.0).
  const myName = (userId && payoutPeople[userId]?.name) || t('Member');
  const [picked, setPicked] = useState<MoneyPart | null>(ask?.part ?? null);
  /** One column: My money stands over the page. On two it is a page beside the list (`picked`): turned, it stays open. */
  const [mineOver, setMineOver] = useState(false);
  useEffect(() => setMineOver(false), [bandId]);
  const openMine = () => {
    setPicked('mine');
    setMineOver(true);
  };
  const mineCard =
    bandId && userId ? (
      <MyEarningsCard bandId={String(bandId)} bandName={selectedBand?.name} userId={userId} name={myName} today={toLocalDateString(now)} mine={mine} failureSaid={allFailed} onOpen={openMine} />
    ) : null;

  // The Duo as a laptop keeps the same order: the first part of the page is on the upright half. The clients'
  // list never fits there whole: its name and its total do, and its rows open the flat half.
  const mineFirst = !isAdmin && !!mineCard;
  const upright = overview && bandId
    ? (
        <div className="flex flex-col gap-6">
          {overview.owing.length > 0 ? <MoneyHead title={t('Clients owe you')} total={owingTotal(overview.owing)} /> : owingCard}
          <MoneyTilesCard overview={overview} threeAcross />
        </div>
      )
    : mineFirst ? mineCard : headline;

  // Per member this year (admins: whole band; members: themselves). With the overview, one card:
  // each musician's money and what they played.
  const memberStatsCard = bandId ? (
    <MemberStatsCard
      bandId={bandId}
      isAdmin={isAdmin}
      currentUserId={user?.id}
      bandName={selectedBand?.name}
      fold={fold}
      totals={overview?.musicians}
      nameOf={(id) => payoutPeople[id]?.name ?? null}
      onMyMoney={two || mine.ready ? openMine : undefined}
    />
  ) : null;

  // Two columns: the parts of the page, in the order the phone has them.
  const parts: { id: MoneyPart; tool?: boolean; icon: React.ReactNode; title: string; line?: React.ReactNode; attention?: boolean; page?: React.ReactNode }[] = [];
  if (two && !allFailed) {
    const year = String(now.getFullYear());
    const mineLost = !mine.ready && mine.state === 'failed';
    const mineRow = userId && (mine.ready || mineLost) ? [{ id: 'mine' as const, icon: <Wallet />, title: t('My money'), line: mineLost ? t('Not loaded') : mine.owed ? `${t('Owed to you')} · ${mine.due}` : mine.line, page: mineLost ? mineCard : undefined }] : [];
    if (!isAdmin) parts.push(...mineRow);
    if (owingCard && overview) parts.push({ id: 'owing', icon: <ArrowDownLeft />, title: t('Clients owe you'), line: overview.owing.length > 0 ? owingTotal(overview.owing) : t('Nobody owes the band right now.'), page: owingCard });
    if (payoutsCard) parts.push({ id: 'payouts', icon: <ArrowUpRight />, title: t('You owe musicians'), line: payoutGigs.length > 0 ? payoutsTotal(payoutGigs) : notArrived.length > 0 ? t('Says it hasn’t arrived · {date}', { date: dateName(new Date(notArrived[0].flaggedAt || notArrived[0].paidAt), { month: 'short', day: 'numeric' }) }) : t('Nothing to send for the gigs you played.'), attention: notArrived.length > 0, page: payoutsCard });
    if (isAdmin) parts.push(...mineRow);
    parts.push({
      id: 'year',
      icon: <Calendar />,
      title: t('This year'),
      line: overview ? yearLine(overview) : dashFailed || moFailed ? t('Not loaded') : `${isAdmin ? t('Total revenue') : t('Total earned')} · ${fmt(totalRevenue)}`,
      page: overview ? headline : <>{headline}{!moFailed && changeCard}</>,
    });
    if (!isAdmin && memberStatsCard) parts.push({ id: 'musicians', icon: <User />, title: t('Your year'), line: year, page: memberStatsCard });
    parts.push({ id: 'months', tool: isAdmin, icon: <BarChart3 />, title: flow ? t('Money in and out') : t('Monthly breakdown'), line: flow ? t('{in} in · {out} out', { in: flowMoney(flow.in), out: flowMoney(flow.out) }) : feesFailed ? t('Not loaded') : year, page: monthCard });
    if (onFlow) parts.push({ id: 'flow', tool: true, icon: <ArrowLeftRight />, title: t('Money flow'), line: t('Every payment and expense, one by one') });
    if (profitCard && overview) parts.push({ id: 'profit', tool: true, icon: <TrendingUp />, title: t('Profit per gig'), line: gigsText(overview.gigs.length), page: profitCard });
    if (byTypeCard) parts.push({ id: 'types', tool: true, icon: <Activity />, title: t('Revenue by event type'), line: feesFailed ? t('Not loaded') : yearGigs === null && bandId ? undefined : byType.rows.length > 0 ? `${typeLabels[byType.rows[0].type]} ${Math.round(byType.rows[0].share * 100)}%` : t('No booked gigs this year yet.'), page: byTypeCard });
    if (isAdmin && memberStatsCard) parts.push({ id: 'musicians', tool: true, icon: <Users />, title: overview ? t('Musicians') : t('Members'), line: overview?.musicians.length ? musiciansTotal(overview.musicians) : year, page: memberStatsCard });
    if (exportsCard) parts.push({ id: 'exports', tool: true, icon: <Download />, title: t('Exports & year-end'), line: t('CSV files to keep or send to your accountant') });
  }
  // It opens on what asks for something, once that is known: a client who owes, then who is to be paid.
  const known = !loading && (isAdmin ? mo.status !== 'loading' && (!bandId || payoutsRaw !== null || !!payoutsFailed) : mine.state !== 'loading' || !bandId);
  // Numbers that did not load come first: said there, with Try again.
  const first: MoneyPart = moFailed && !overview ? 'year' : overview?.owing.length ? 'owing' : payoutGigs.length > 0 || notArrived.length > 0 ? 'payouts' : !isAdmin && mine.owed ? 'mine' : 'year';
  const ids = parts.map((p) => p.id);
  const scope = String(bandId ?? '');
  const resting = useRestingId({ on: two && known && !allFailed, open: picked, ids, first, scope, folds: !two }) as MoneyPart | null;
  const litId = resting ?? picked;
  const shown = parts.find((p) => p.id === litId) ?? null;
  useRestingTouch(!!resting, () => setPicked(resting));
  useLeftOpen('analytics', 'picked', picked, setPicked, { scope, ready: known, inList: true });
  const pickBeside = usePickBeside();
  /** One column: a card opened is the part being read, beside the list once the screen has two. */
  const openParts = useRef<MoneyPart[]>([]);
  const onReadCard = useCallback((testId: string, open: boolean) => {
    const part = (Object.keys(CARD_OF) as MoneyPart[]).find((id) => CARD_OF[id]?.includes(testId));
    if (!part) return;
    // Several can be open: folding the last one leaves the one opened before it.
    openParts.current = [...openParts.current.filter((x) => x !== part), ...(open ? [part] : [])];
    setPicked((was) => (open ? part : was === part ? openParts.current[openParts.current.length - 1] ?? null : was));
  }, []);
  // One column again with a part read beside the list: that one is open, and in sight.
  const wasTwo = useRef(two);
  const read = useRef<string[] | null>(null);
  if (wasTwo.current !== two) {
    wasTwo.current = two;
    read.current = two || !picked ? null : CARD_OF[picked] ?? null;
    openParts.current = read.current && picked ? [picked] : [];
  }
  useLayoutEffect(() => {
    const card = !two && read.current ? document.querySelector<HTMLElement>(read.current.map((id) => `[data-testid="${id}"]`).join()) : null;
    // Its name: the page's place after a turn puts it in sight (useScrollOnTurn).
    const name = card?.querySelector('h2, h3') ?? card;
    if (!name) return;
    name.setAttribute('data-was-beside', '');
    const at = window.setTimeout(() => name.removeAttribute('data-was-beside'), 1000);
    return () => {
      window.clearTimeout(at);
      name.removeAttribute('data-was-beside');
    };
  }, [two]);
  const latest = useRef({ onFlow, onAsked });
  latest.current = { onFlow, onAsked };
  useEffect(() => {
    if (!ask) return;
    setPicked(ask.part);
    latest.current.onAsked?.();
  }, [ask]);
  const flowBeside = two && known && !ask ? litId === 'flow' : null;
  useLayoutEffect(() => {
    if (flowBeside !== null) latest.current.onFlow?.(flowBeside);
  }, [flowBeside]);
  const [exportsFoot, setExportsFoot] = useState<HTMLElement | null>(null);

  const yearEnd = isAdmin && overview && bandId && (
    <YearEndSheet
      open={exportsOpen}
      onClose={() => setExportsOpen(false)}
      bandId={String(bandId)}
      bandName={selectedBand?.name || ''}
      currency={(selectedBand as { pricing_currency?: string } | null)?.pricing_currency ?? null}
      timeZone={(selectedBand as { time_zone?: string | null } | null)?.time_zone ?? null}
    />
  );
  const mineBeside = shown?.id === 'mine' && !shown.page;
  useLayoutEffect(() => {
    if (two && known) setMineOver(picked === 'mine' && mineBeside);
  }, [two, known, picked, mineBeside]);
  const myMoney = bandId && userId && mine.ready && (
    <MyMoneySheet
      beside={two}
      open={two ? mineBeside : mineOver}
      onClose={() => {
        setMineOver(false);
        setPicked((p) => (p === 'mine' ? null : p));
      }}
      bandId={String(bandId)}
      bandName={selectedBand?.name}
      userId={userId}
      name={myName}
      today={toLocalDateString(now)}
      formatMoney={(n, cents) => moneyWithCents(n, sym(), intlLocale(), cents)}
    />
  );
  /** Always in the same place of the page, whatever its shape: open and half typed, they stay as they are. */
  const sheets = (
    <React.Fragment key="sheets">
      {yearEnd}
      {askClient.layer}
      {payoutsSheet.layer}
      {myMoney}
    </React.Fragment>
  );
  const help = <AcademyHelpButton article="analytics" />;

  /** What stands beside the list for the row picked. */
  const beside = () => {
    if (!shown) return null;
    // (Money flow stands there too, drawn by the app: `onFlow`.)
    // My money is held by the page (`myMoney`).
    if (shown.id === 'flow' || (shown.id === 'mine' && !shown.page)) return null;
    const head = <PaneHead title={shown.title} facts={overline} />;
    if (shown.id === 'exports')
      return (
        <BesidePane key={shown.id} label={shown.title} head={head} foot={setExportsFoot} testId="money-pane">
          <p className="bw-body-md text-muted-foreground">{t('Income, expenses and payouts as CSV by payment date, and the year’s totals per musician.')}</p>
          <InPageAction slot={exportsFoot}>
            <BottomAction words={t('Open exports')} icon={<Download />} onClick={() => setExportsOpen(true)} />
          </InPageAction>
        </BesidePane>
      );
    return (
      <BesidePane key={shown.id} label={shown.title} head={head} testId="money-pane">
        <OnItsPage.Provider value>{shown.page}</OnItsPage.Provider>
      </BesidePane>
    );
  };

  if (two) {
    const row = ({ id, icon, title, line, attention }: (typeof parts)[number]) => (
      <HubRow key={id} icon={icon} title={title} line={line} attention={attention} open={litId === id} testId={`money-row-${id}`} onClick={() => pickBeside(() => setPicked(id))} />
    );
    const tools = parts.filter((p) => p.tool);
    return (
      <>
        <HubLayout
          hub="analytics"
          title={t('Money')}
          overline={overline}
          onBack={onClose}
          actions={help}
          detailOpen={!!shown}
          waiting={!known}
          start={
            allFailed
              ? {
                  failed: {
                    message: t('Couldn’t load your numbers'),
                    noSignal: t('Not loaded'),
                    retrying: mo.retrying,
                    onRetry: retryAll,
                  },
                }
              : undefined
          }
          data-testid="money-page"
        >
          {!known ? (
            <SkeletonRows look="cards" label={t('Loading your numbers')} />
          ) : (
            <div className="flex flex-col gap-8">
              {parts.length > 0 && <HubGroup title={t('Overview')}>{parts.filter((p) => !p.tool).map(row)}</HubGroup>}
              {tools.length > 0 && <HubGroup title={t('More tools')}>{tools.map(row)}</HubGroup>}
              {/* Why the numbers stop there: under the list, since it is true of every part. */}
              {windowNote}
            </div>
          )}
        </HubLayout>
        {beside()}
        {sheets}
      </>
    );
  }

  const page = loading ? (
    <SkeletonRows look="cards" label={t('Loading your numbers')} />
  ) : overview ? (
    <>
      <div className="flex flex-col gap-8">
        {laptop && overview.owing.length === 0 ? null : owingCard}
        {payoutsCard}
        {mineCard}
        {headline}
        {/* Folded, the months would hide it: why the numbers stop there is said with them. */}
        {fold && windowNote}
      </div>
      {fold ? (
        <div className="mt-4 flex flex-col gap-3">
          <HomeLabel>{t('More tools')}</HomeLabel>
          <div className="rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
            {monthCard}
            {onOpenMoneyFlow && (
              <ToolRow title={t('Money flow')} line={t('Every payment and expense, one by one')} onOpen={onOpenMoneyFlow} testId="money-open-flow" />
            )}
            {profitCard}
            {byTypeCard}
            {memberStatsCard}
            {exportsCard}
          </div>
        </div>
      ) : (
        <>
          {monthCard}
          {profitCard}
          {byTypeCard}
          {memberStatsCard}
          {exportsCard}
        </>
      )}
    </>
  ) : (
    // A member, or an overview that did not load.
    <>
      {mineFirst && !laptop && mineCard}
      {(!laptop || upright !== headline) && headline}
      {payoutsCard}
      {isAdmin && mineCard}
      {!isAdmin && memberStatsCard}
      {changeCard}
      {!allFailed && monthCard}
      {!allFailed && byTypeCard}
      {isAdmin && !allFailed && memberStatsCard}
    </>
  );

  // Upright on a tablet: the same column as every page of the band, as wide as the window.
  if (shell === 'top')
    return (
      <>
        <HubLayout hub="analytics" title={t('Money')} overline={overline} onBack={onClose} actions={help} data-testid="money-page">
          <WasBeside.Provider value={read.current}>
            <ReadCard.Provider value={onReadCard}>
              <div className="flex flex-col gap-4">{page}</div>
            </ReadCard.Provider>
          </WasBeside.Provider>
        </HubLayout>
        {sheets}
      </>
    );

  return (
    <>
      <motion.div
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
        {...leftScroll('analytics', 'page')}
        className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground overflow-y-auto overflow-x-hidden"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      >
        <ScreenHeader sticky collapseTitle={t('Money')} onBack={onClose} overline={overline} actions={help} title={t('Money')}>
          {laptop && !loading && <div className="bw-hub-fold" data-full="">{upright}</div>}
        </ScreenHeader>

        <div className="px-4 pt-4 flex flex-col gap-4 mx-auto w-full max-w-2xl" style={{ paddingBottom: 'calc(var(--safe-bottom) + 40px)' }}>
          <WasBeside.Provider value={read.current}>
            <ReadCard.Provider value={onReadCard}>{page}</ReadCard.Provider>
          </WasBeside.Provider>
        </div>
      </motion.div>
      {sheets}
    </>
  );
};
