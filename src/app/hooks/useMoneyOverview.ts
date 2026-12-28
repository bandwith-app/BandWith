import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getMoneyOverviewRows } from '@/lib/services/moneyOverview';
import { joinOverviewRows, limitOverviewRows, moneyOverview, OVERVIEW_SPANS, type MoneyOverview, type OverviewRows } from '@/lib/moneyOverview';
import { MONEY_FLOW_CHANGED, moneyFlow, withoutTwice, type MoneyFlow } from '@/lib/moneyFlow';
import { useCurrency } from '@/lib/currency';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { toLocalDateString } from '@/lib/dates';

/** Months of the cash chart, oldest first, the current month last. */
export const CASH_MONTHS = 6;

export interface MoneyOverviewState {
  /** loading: first load. missing: the database has no bw_money_overview yet (before 212). off: not an admin. */
  status: 'off' | 'loading' | 'ready' | 'missing' | 'error';
  overview: MoneyOverview | null;
  rows: OverviewRows | null;
  /** What came in and went out this year: the same numbers as Money flow. */
  flow: MoneyFlow | null;
  /** The last CASH_MONTHS months, cash basis (they may reach into last year). */
  cash: { month: string; in: number; out: number; approx: boolean }[];
  reload: () => void;
  /** A reload after a failed read is on its way (179: Try again shows it is working). */
  retrying: boolean;
  /** The numbers on screen are an older copy: the last reload failed (179 review L9). */
  stale: boolean;
  /** When the numbers on screen were read (ms), or null. */
  loadedAt: number | null;
}

/**
 * The money overview of a band for the current year (plan F6). Admins only:
 * pass a null band for anyone else and nothing is asked. `windowStart`
 * (paid plans §4.3): the first day a plan with an analytics window shows.
 */
export function useMoneyOverview(bandId: string | null | undefined, windowStart: string | null = null): MoneyOverviewState {
  const [rows, setRows] = useState<OverviewRows | null>(null);
  const [status, setStatus] = useState<MoneyOverviewState['status']>(bandId ? 'loading' : 'off');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  // The band the rows on screen belong to: another band never shows them while it loads.
  const rowsBand = useRef<string | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const reload = useCallback(() => setTick((n) => n + 1), []);
  // The band's currency: a gig saved in another one is counted apart (180).
  const { code: currency } = useCurrency();

  useEffect(() => {
    if (!bandId) {
      rowsBand.current = null;
      setRows(null);
      setStatus('off');
      setStale(false);
      setLoadedAt(null);
      return;
    }
    if (rowsBand.current !== String(bandId)) {
      rowsBand.current = String(bandId);
      setRows(null);
      setStatus('loading');
      setStale(false);
      setLoadedAt(null);
    }
    let cancelled = false;
    const now = new Date();
    const year = now.getFullYear();
    // The year's tiles and the chart's months when they start last year; and (review M6, F2) who owes
    // and what is coming, of the years before and of the ones ahead: the year changing takes no debt
    // off the page, and a gig on January 2 is there on December 31. One call reads three years.
    const spans = OVERVIEW_SPANS(year);
    // A failed reload keeps the numbers already shown, marked as an older copy (L9).
    const failed = () => {
      if (statusRef.current === 'ready') setStale(true);
      else setStatus('error');
    };
    setBusy(true);
    void Promise.all([
      getMoneyOverviewRows(String(bandId), ...spans.main, { typedIncome: true }),
      ...spans.others.map((s) => getMoneyOverviewRows(String(bandId), ...s)),
    ]).then((all) => {
      if (cancelled) return;
      setBusy(false);
      if (all[0].missing) setStatus('missing');
      // One part not read: no total made of what is left.
      else if (all.some((res) => res.error || !res.data)) failed();
      else {
        setRows(joinOverviewRows(all.map((res) => res.data!)));
        setStatus('ready');
        setStale(false);
        setLoadedAt(Date.now());
      }
    }, () => {
      // 179: a read that threw is a failed read too, never a screen left loading.
      if (cancelled) return;
      setBusy(false);
      failed();
    });
    return () => {
      cancelled = true;
    };
  }, [bandId, tick]);

  // Payouts marked paid elsewhere on the screen (the payouts card) move the numbers, and so
  // does an entry added or deleted in Money flow, which opens over this page.
  useEffect(() => {
    if (!bandId) return;
    window.addEventListener(PAYOUTS_CHANGED, reload);
    window.addEventListener(MONEY_FLOW_CHANGED, reload);
    return () => {
      window.removeEventListener(PAYOUTS_CHANGED, reload);
      window.removeEventListener(MONEY_FLOW_CHANGED, reload);
    };
  }, [bandId, reload]);

  return useMemo(() => {
    const retrying = status === 'error' && busy;
    if (!rows || status !== 'ready') return { status, overview: null, rows: null, flow: null, cash: [], reload, retrying, stale: false, loadedAt: null };
    const now = new Date();
    const shown = limitOverviewRows(rows, windowStart);
    const flow = moneyFlow(rows, { year: now.getFullYear(), currency });
    const cash = Array.from({ length: CASH_MONTHS }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (CASH_MONTHS - 1 - i), 1);
      const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      // A month before the plan's window stays empty, as in the other chart.
      const m = windowStart && month < windowStart.slice(0, 7) ? undefined : flow.months[month];
      return { month, in: m?.in ?? 0, out: m?.out ?? 0, approx: !!m?.approx };
    });
    return { status, overview: moneyOverview(withoutTwice(shown, flow), { year: now.getFullYear(), today: toLocalDateString(now), currency }), rows: shown, flow, cash, reload, retrying, stale, loadedAt };
  }, [rows, status, windowStart, reload, currency, busy, stale, loadedAt]);
}
