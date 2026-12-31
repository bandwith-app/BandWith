import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight } from '@/app/components/icons';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { getActiveSymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { intlLocale, useT } from '@/lib/i18n';
import { EVERY_DAY, moneyByCurrency, openTotals, playedTotal, statementTotalsByCurrency, type StatementRow } from '@/lib/payouts';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { getMemberStatement } from '@/lib/services/payouts';
import { MoneyHead } from './MoneyOverviewCards';
import { MyMoneySheet } from './MyMoneySheet';

const format = (n: number, cents?: boolean) => moneyWithCents(n, getActiveSymbol(), intlLocale(), cents);

/** What the band still owes the viewer, and what their gigs of the year are worth. */
export function useMyEarnings({ bandId, userId, today, retry }: { bandId: string; userId: string; today: string; retry?: number }) {
  const t = useT();
  const year = today.slice(0, 4);
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  // `off`: a database without statements. Nothing is said about money it can't read.
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'off'>('loading');
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!bandId || !userId) return;
    let live = true;
    void getMemberStatement(bandId, userId, ...EVERY_DAY)
      .then((res) => {
        if (!live) return;
        if (res.unavailable) setState('off');
        else if (res.error) setState('failed');
        else {
          setRows(res.data);
          setState('ready');
        }
      })
      .catch(() => live && setState('failed'));
    return () => {
      live = false;
    };
  }, [bandId, userId, tick, retry]);
  useEffect(() => {
    window.addEventListener(PAYOUTS_CHANGED, reload);
    return () => window.removeEventListener(PAYOUTS_CHANGED, reload);
  }, [reload]);

  const sums = useMemo(() => openTotals(rows ?? [], today), [rows, today]);
  const ofYear = useMemo(() => statementTotalsByCurrency((rows ?? []).filter((r) => r.date.startsWith(`${year}-`)), today), [rows, year, today]);
  const sent = sums.some((g) => g.totals.sent > 0);
  return {
    ready: !!rows,
    state,
    reload,
    due: moneyByCurrency(sums, (x) => x.due, format),
    owed: sums.some((g) => g.totals.due > 0),
    sent,
    /** "$450 from gigs played in 2026 · $120 sent, to confirm". */
    line: [
      t('{amount} from gigs played in {year}', { amount: moneyByCurrency(ofYear, playedTotal, format), year }),
      sent ? t('{amount} sent, to confirm', { amount: moneyByCurrency(sums, (x) => x.sent, format) }) : null,
    ].filter(Boolean).join(' · '),
  };
}

/**
 * 2.0: the viewer's own part of the money page: what the band still owes them, big (every
 * year's gigs), and what their gigs of the year are worth; a tap opens My money. It asks the server for
 * their own rows only (bw_member_statement), as My money does.
 */
export const MyEarningsCard: React.FC<{ bandId: string; bandName?: string | null; userId: string; name: string; today: string; mine: ReturnType<typeof useMyEarnings>; bands?: React.ComponentProps<typeof MyMoneySheet>['bands']; /** The page already says nothing could be loaded, and its Try again reads this too (`retry`). */ failureSaid?: boolean; /** The page holds My money: it stays open as the tablet is turned. */ onOpen?: () => void }> = ({ bandId, bandName, userId, name, today, mine, bands, failureSaid, onOpen }) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (mine.state === 'off' || (!mine.ready && (mine.state === 'loading' || failureSaid))) return null;
  if (!mine.ready)
    return (
      <section className="flex flex-col gap-3">
        <MoneyHead title={t('Owed to you')} />
        <LoadFailed compact message={t('Couldn’t load your numbers')} noSignal={t('Not loaded')} onRetry={mine.reload} />
      </section>
    );

  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="money-mine" aria-label={t('Owed to you')}>
      <MoneyHead title={t('Owed to you')} rank={3} total={mine.due} />
      <button
        type="button"
        onClick={onOpen ?? (() => setOpen(true))}
        className="w-full min-h-[64px] rounded-[24px] bg-card text-card-foreground px-4 py-3 flex items-center gap-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        <span className="flex-1 min-w-0 flex flex-col gap-1">
          <span className={ROW_TITLE}>{t('My money')}</span>
          <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{mine.line}</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {!onOpen && <MyMoneySheet open={open} onClose={() => setOpen(false)} bandId={bandId} bandName={bandName} userId={userId} name={name} today={today} formatMoney={format} bands={bands} />}
    </section>
  );
};
