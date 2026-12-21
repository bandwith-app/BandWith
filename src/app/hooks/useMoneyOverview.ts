import { useCallback, useEffect, useMemo, useState } from 'react';
import { getMoneyOverviewRows } from '@/lib/services/moneyOverview';
import { bandCurrencyRows, cashByMonth, limitOverviewRows, moneyOverview, type MoneyOverview, type OverviewRows } from '@/lib/moneyOverview';
import { useCurrency } from '@/lib/currency';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { toLocalDateString } from '@/lib/dates';

/** Months of the cash chart, oldest first, the current month last. */
export const CASH_MONTHS = 6;
/** Years before this one read for the clients who still owe (the chart's months are within them). */
export const OWING_YEARS_BACK = 2;

export interface MoneyOverviewState {
  /** loading: first load. missing: the database has no bw_money_overview yet (before 212). off: not an admin. */
  status: 'off' | 'loading' | 'ready' | 'missing' | 'error';
  overview: MoneyOverview | null;
  rows: OverviewRows | null;
  /** The last CASH_MONTHS months, cash basis (they may reach into last year). */
  cash: { month: string; in: number; out: number; approx: boolean }[];
  reload: () => void;
  /** A reload after a failed read is on its way (179: Try again shows it is working). */
  retrying: boolean;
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
  const reload = useCallback(() => setTick((n) => n + 1), []);
  // The band's currency: a gig saved in another one is counted apart (180).
  const { code: currency } = useCurrency();

  useEffect(() => {
    if (!bandId) {
      setRows(null);
      setStatus('off');
      return;
    }
    let cancelled = false;
    const now = new Date();
    const year = now.getFullYear();
    // The year's tiles, the chart's months when they start last year, and (review M6) the
    // clients who still owe for a gig of the two years before: in January, December's unpaid
    // balances stay. Two years back is as far as bw_money_overview reads in one call (1100 days).
    const from = `${year - OWING_YEARS_BACK}-01-01`;
    setBusy(true);
    void getMoneyOverviewRows(String(bandId), from, `${year}-12-31`).then((res) => {
      if (cancelled) return;
      setBusy(false);
      if (res.missing) setStatus('missing');
      // A failed reload keeps the numbers already shown.
      else if (res.error || !res.data) setStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
      else {
        setRows(res.data);
        setStatus('ready');
      }
    }, () => {
      // 179: a read that threw is a failed read too, never a screen left loading.
      if (cancelled) return;
      setBusy(false);
      setStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
    });
    return () => {
      cancelled = true;
    };
  }, [bandId, tick]);

  // Payouts marked paid elsewhere on the screen (the payouts card) move the numbers.
  useEffect(() => {
    if (!bandId) return;
    window.addEventListener(PAYOUTS_CHANGED, reload);
    return () => window.removeEventListener(PAYOUTS_CHANGED, reload);
  }, [bandId, reload]);

  return useMemo(() => {
    const retrying = status === 'error' && busy;
    if (!rows || status !== 'ready') return { status, overview: null, rows: null, cash: [], reload, retrying };
    const now = new Date();
    const shown = limitOverviewRows(rows, windowStart);
    const byMonth = cashByMonth(bandCurrencyRows(shown, currency));
    const cash = Array.from({ length: CASH_MONTHS }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (CASH_MONTHS - 1 - i), 1);
      const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const m = byMonth.get(month);
      return { month, in: m?.in ?? 0, out: m?.out ?? 0, approx: !!m?.approx };
    });
    return { status, overview: moneyOverview(shown, { year: now.getFullYear(), today: toLocalDateString(now), currency }), rows: shown, cash, reload, retrying };
  }, [rows, status, windowStart, reload, currency, busy]);
}
