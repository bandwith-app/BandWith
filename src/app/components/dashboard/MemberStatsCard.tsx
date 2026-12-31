import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, Wallet } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { Tag } from '@/app/components/bw/Screen';
import { MoneyCard, MusicianMoneyLines, musicianAmount, musiciansTotal } from '@/app/components/money/MoneyOverviewCards';
import type { MusicianYear } from '@/lib/moneyOverview';
import { getBandMembers } from '@/lib/services/bands';
import { getMemberStats } from '@/lib/services/memberStats';
import { orderMemberStats, stillOwed, type MemberStats } from '@/lib/memberStats';
import { initialsOf } from '@/app/components/event/parts';
import { personName } from '@/lib/personName';
import { lineupNames } from '@/lib/services/lineupNames';
import { getActiveSymbol, money } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { MyMoneySheet } from '@/app/components/money/MyMoneySheet';
import { toLocalDateString } from '@/lib/dates';
import { intlLocale, useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { EmptyState } from '@/app/components/ui/EmptyState';

/** `before`: what the years before left open (F2: what is owed is never cut by a year). */
type Row = MemberStats & { name: string; instrument?: string; onlyMoney?: boolean; before?: MemberStats };

/** Someone the overview counts and the statistics do not (yet): only their gigs and money are known. */
const NO_STATS = { is_active: true, gigs_played: 0, gigs_upcoming: 0, rehearsals: 0, declined: 0, pending: 0, earned: 0, paid: 0, sent: 0 };

const hasActivity = (s: MemberStats) =>
  s.gigs_played + s.gigs_upcoming + s.rehearsals + s.declined + s.pending > 0 || s.earned > 0;

/** A musician's row; your own opens My money on a tap anywhere on it. */
const StatsRow: React.FC<{ i: number; onOpen?: () => void; children: React.ReactNode }> = ({ i, onOpen, children }) => {
  const card = useCardOpen(onOpen);
  return (
    <motion.li
      {...card}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3 + i * 0.05 }}
      className="flex items-start gap-3 min-w-0"
    >
      {children}
    </motion.li>
  );
};

/**
 * This year per member (bw_member_stats, migration 083): gigs played and
 * coming up, rehearsals, declines, answers pending, fees earned and still
 * unpaid. Admins see the whole band; a member sees only their own row.
 *
 * Plan F4: the viewer's own row opens "My money" (their gigs, fee, paid or
 * due, year total, statement PDF). Only on their own row: an admin makes
 * another musician's statement from the gig's fee sheet (F3).
 *
 * `totals` (2.0, admins): the money overview's year per musician. One row a person then says
 * both: what their gigs are worth, paid and still to pay, and what they played.
 */
export const MemberStatsCard: React.FC<{ bandId: string; isAdmin: boolean; currentUserId?: string; bandName?: string | null; fold?: boolean; totals?: MusicianYear[]; nameOf?: (userId: string) => string | null; /** My money has a page of its own beside the list: it opens there. */ onMyMoney?: () => void }> = ({
  onMyMoney,
  fold,
  totals,
  nameOf,
  bandId,
  isAdmin,
  currentUserId,
  bandName,
}) => {
  const t = useT();
  const year = new Date().getFullYear();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const retry = useCallback(() => setReloadKey((k) => k + 1), []);
  const [myMoneyOpen, setMyMoneyOpen] = useState(false);
  const withTotals = !!totals;
  const me = rows?.find((r) => r.user_id === currentUserId);

  useEffect(() => {
    let cancelled = false;
    setError(false);
    (async () => {
      const today = toLocalDateString(new Date());
      const [{ data: stats, error: statsError }, { data: roster }, before] = await Promise.all([
        getMemberStats(bandId, `${year}-01-01`, `${year}-12-31`, today),
        getBandMembers(bandId),
        // With the overview's totals the money comes from there.
        withTotals ? { data: [] as MemberStats[], error: null } : getMemberStats(bandId, '2000-01-01', `${year - 1}-12-31`, today),
      ]);
      if (cancelled) return;
      if (statsError || before.error) {
        // Keep what is on screen; offer a retry.
        setError(true);
        setRows((prev) => prev ?? []);
        return;
      }
      const open = new Map(before.data.map((s) => [s.user_id, s]));
      const info = new Map((roster || []).map((m) => [m.user_id, m]));
      // Former members are not on the active roster: name them from profiles.
      const missing = stats.filter((s) => !info.has(s.user_id)).map((s) => s.user_id);
      // Names only (231: their profile is closed to the band once they left).
      const profileNames = missing.length > 0 ? await lineupNames(missing) : new Map<string, string>();
      if (cancelled) return;
      const named: Row[] = stats
        .filter((s) => s.is_active || hasActivity(s) || stillOwed(open.get(s.user_id) ?? NO_STATS) > 0)
        .map((s) => {
          const m = info.get(s.user_id);
          const name =
            personName(m?.profile as any, '') ||
            m?.stage_name ||
            profileNames.get(s.user_id) ||
            (s.user_id === currentUserId ? t('You') : t('Unknown musician'));
          return { ...s, before: open.get(s.user_id), is_active: s.is_active && !!m, name, instrument: m?.instrument || undefined };
        });
      setRows(orderMemberStats(named, currentUserId));
    })();
    return () => {
      cancelled = true;
    };
  }, [bandId, year, currentUserId, reloadKey, withTotals, t]);

  const totalOf = new Map((totals ?? []).map((m) => [m.userId, m]));
  // The overview's musicians are there at once, and stay when the rest did not load.
  const people: Row[] | null = totals
    ? [
        ...(rows ?? []),
        ...totals
          .filter((m) => !rows?.some((r) => r.user_id === m.userId))
          .map((m) => ({ ...NO_STATS, user_id: m.userId, gigs_played: m.gigs, name: nameOf?.(m.userId) || m.name || t('Unknown musician'), onlyMoney: true })),
      ]
    : rows;
  const side = totals
    ? fold && totals.length > 0 ? musiciansTotal(totals) : year
    : fold && error ? t("Couldn't load member stats.") : fold && rows?.length ? t('Gigs played, earned and still owed', { ...(isAdmin && { context: 'toPay' }) }) : year;

  return (
    <MoneyCard title={totals ? t('Musicians') : isAdmin ? t('Members') : t('Your year')} side={side} fold={fold} testId={totals ? 'money-musicians' : 'money-members'}>

      {people === null || (rows === null && people.length === 0) ? (
        <div className="flex justify-center py-4">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <>
          {error && (
            <div role="alert" className="flex items-center justify-between gap-3">
              <p className="bw-body-sm text-muted-foreground">{t("Couldn't load member stats.")}</p>
              <PillButton variant="outline" size="sm" fullWidth={false} onClick={retry}>
                {t('Try again')}
              </PillButton>
            </div>
          )}
          {totals && people.length === 0 && !error && <EmptyState bare>{t('No musician fees on this year’s gigs yet.')}</EmptyState>}
          {people.length > 0 && (
            <ul className="flex flex-col gap-4">
              {people.map((s, i) => {
                const fees = totalOf.get(s.user_id);
                const owed = stillOwed(s) + stillOwed(s.before ?? NO_STATS);
                const sent = (s.sent || 0) + (s.before?.sent || 0);
                const facts = s.onlyMoney ? [s.gigs_played === 1 ? t('{count} gig', { count: 1 }) : t('{count} gigs', { count: s.gigs_played })] : [
                  t('{count} played', { count: s.gigs_played }),
                  t('{count} coming up', { count: s.gigs_upcoming }),
                  s.rehearsals === 1
                    ? t('{count} rehearsal', { count: s.rehearsals })
                    : t('{count} rehearsals', { count: s.rehearsals }),
                  s.declined > 0 ? t('{count} declined', { count: s.declined }) : null,
                  s.pending > 0 ? t('{count} awaiting reply', { count: s.pending }) : null,
                ].filter(Boolean) as string[];
                return (
                  <StatsRow
                    key={s.user_id}
                    i={i}
                    onOpen={s.user_id === currentUserId && s.is_active ? onMyMoney ?? (() => setMyMoneyOpen(true)) : undefined}
                  >
                    <span
                      aria-hidden
                      className="w-10 h-10 shrink-0 rounded-full bg-background border border-border flex items-center justify-center bw-label-sm"
                    >
                      {initialsOf(s.name)}
                    </span>
                    <div className="flex-1 min-w-0 flex flex-col gap-1" data-testid={fees ? 'money-musician-row' : undefined}>
                      <div data-large-stack className="flex items-baseline justify-between gap-3 min-w-0">
                        <span data-large-stack className="flex items-baseline gap-2 min-w-0">
                          <span className="bw-label-md truncate">{s.name}</span>
                          {s.instrument && (
                            <span className="bw-body-sm text-muted-foreground truncate">{instrumentText(s.instrument)}</span>
                          )}
                        </span>
                        {fees ? (
                          <span className="bw-label-md text-right tabular-nums [overflow-wrap:anywhere]">{musicianAmount(fees)}</span>
                        ) : s.earned > 0 && <span className="bw-label-md shrink-0 tabular-nums">{money(s.earned, 'auto')}</span>}
                      </div>
                      {fees && <MusicianMoneyLines m={fees} year={year} />}
                      <p className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{facts.join(' · ')}</p>
                      {((!fees && (owed > 0 || sent > 0)) || !s.is_active) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {!fees && sent > 0 && <Tag>{t('{amount} not received yet', { amount: money(sent, 'auto') })}</Tag>}
                          {!fees && owed > 0 && <Tag>{t('{amount} owed', { amount: money(owed, 'auto'), ...(s.user_id !== currentUserId && { context: 'toPay' }) })}</Tag>}
                          {!s.is_active && <Tag>{t('Former member')}</Tag>}
                        </div>
                      )}
                      {s.user_id === currentUserId && s.is_active && (
                        <PillButton
                          variant="outline"
                          size="sm"
                          fullWidth={false}
                          className="self-start mt-1"
                          icon={<Wallet className="w-4 h-4" />}
                          data-card-primary
                          onClick={onMyMoney ?? (() => setMyMoneyOpen(true))}
                        >
                          {t('My money')}
                        </PillButton>
                      )}
                    </div>
                  </StatsRow>
                );
              })}
            </ul>
          )}
        </>
      )}
      {currentUserId && me && (
        <MyMoneySheet
          open={myMoneyOpen}
          onClose={() => setMyMoneyOpen(false)}
          bandId={bandId}
          bandName={bandName}
          userId={currentUserId}
          name={me.name}
          today={toLocalDateString(new Date())}
          formatMoney={(n, cents) => moneyWithCents(n, getActiveSymbol(), intlLocale(), cents)}
        />
      )}
    </MoneyCard>
  );
};
