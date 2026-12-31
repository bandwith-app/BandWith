import React, { useState } from 'react';
import { AlertTriangle, ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { MoneyHead } from '@/app/components/money/MoneyOverviewCards';
import { currencySymbol, money } from '@/lib/currency';
import { dateName, intlLocale, useT } from '@/lib/i18n';
import { moneyWithCents } from '@/lib/gigExpenses';
import { isSharesLocked, payEventMembers, setMemberPayout } from '@/lib/services/payouts';
import { PAYOUTS_CHANGED, type AwaitingPayout, type GigPayouts } from '@/lib/payoutsDue';
import { instrumentText } from '@/lib/instruments';
import { PayoutSheet } from '@/app/components/event/PayoutSheet';
import { showAppToast } from '@/lib/appToast';
import { todayLocal } from '@/lib/dates';
import type { PayoutDetails } from '@/lib/payouts';

/** Review 12-21: a gig saved in another currency reads its own (as Home's "Your turn"). */
const gigMoney = (n: number, currency?: string | null): string =>
  currency ? moneyWithCents(n, currencySymbol(currency), intlLocale()) : money(n, 'auto');

/** What is owed to the musicians: one total per currency (180), dollars and euros are never added up. */
export const payoutsTotal = (gigs: GigPayouts[]): string => {
  const sums = new Map<string, number>();
  for (const g of gigs) sums.set(g.currency ?? '', (sums.get(g.currency ?? '') ?? 0) + Math.round(g.total * 100));
  // The band's own currency first, as in what clients owe.
  return [...sums.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0)).map(([currency, c]) => gigMoney(c / 100, currency || null)).join(' · ');
};

const ACT =
  'self-end mt-2 min-h-11 px-4 rounded-full bw-label-sm transition-transform active:scale-[var(--press-scale,0.97)] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground';
const ACT_FIRST = 'bg-accent text-accent-foreground';
const ACT_NEXT = 'border-[1.5px] border-foreground/40 text-foreground';

export interface PayoutPerson {
  name: string;
  initials: string;
  instrument?: string | null;
}

/** "Mark as sent" for a whole gig: which one is asked about, its sheet (`layer`, drawn by whoever holds it), and which gig shows its musicians. */
export function usePayoutsSheet(gigs: GigPayouts[], people: Record<string, PayoutPerson>) {
  const t = useT();
  const [marking, setMarking] = useState<string | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [refusedLocked, setRefusedLocked] = useState(false);
  // The gig whose "Mark all as sent" sheet is open.
  const [asking, setAsking] = useState<string | null>(null);
  // The gig whose musicians are listed.
  const [shown, setShown] = useState<string | null>(null);
  const askingGig = gigs.find((g) => g.eventId === asking) ?? null;

  const ask = (eventId: string) => {
    setErrorFor(null);
    setAsking(eventId);
  };

  const markAll = async (eventId: string, details: PayoutDetails) => {
    if (marking) return;
    setMarking(eventId);
    setErrorFor(null);
    const { data, error } = await payEventMembers(eventId, details);
    setMarking(null);
    if (error) {
      setRefusedLocked(isSharesLocked(error));
      setErrorFor(eventId);
      return;
    }
    setAsking(null);
    // Home and this card reload (usePayoutsDue listens).
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    const sent = data.map((r) => r.user_id).filter(Boolean);
    // Review 12-21: another admin or device sent them meanwhile: nothing to undo.
    if (sent.length === 0) {
      showAppToast(t('Already sent'), 'info');
      return;
    }
    showAppToast(t('Marked as sent'), 'success', { label: t('Undo'), onClick: () => undoAll(eventId, sent) });
  };

  /** Undo: every payout of that tap taken back (as the gig's "Undo this payout"). Works after the card is gone. */
  const undoAll = async (eventId: string, userIds: string[]) => {
    const results = await Promise.all(userIds.map((u) => setMemberPayout(eventId, u, false)));
    window.dispatchEvent(new Event(PAYOUTS_CHANGED));
    if (results.some((r) => r.error)) showAppToast(t('Couldn’t undo every payout. Open the gig to check them.'), 'error');
  };

  // 12-20 #175: who gets what and when, before anyone is told.
  const layer = (
    <PayoutSheet
      open={!!askingGig}
      onClose={() => setAsking(null)}
      who={askingGig ? (askingGig.payouts.length === 1 ? t('{count} musician', { count: 1 }) : t('{count} musicians', { count: askingGig.payouts.length })) : ''}
      amount={askingGig ? gigMoney(askingGig.total, askingGig.currency) : ''}
      lines={askingGig?.payouts.map((p) => ({ name: people[p.userId]?.name ?? t('Member'), amount: p.fee }))}
      formatAmount={(n) => gigMoney(n, askingGig?.currency)}
      today={todayLocal()}
      title={t('Mark as sent?')}
      tells
      awaitsReceipt
      // UX audit 12-15 D-5: no one method is recorded for everyone.
      bulk
      onConfirm={(details) => askingGig && void markAll(askingGig.eventId, details)}
      saving={!!askingGig && marking === askingGig.eventId}
      error={
        askingGig && errorFor === askingGig.eventId
          ? refusedLocked
            ? t('The client has not paid this gig in full yet. The shares unlock when they have.')
            : t('Could not mark the payouts as sent. Try again.')
          : null
      }
    />
  );
  return { ask, marking, shown, setShown, layer };
}

/**
 * Analytics "Payouts due" (Figma "Phone · Next / Analytics", "Duo · Next /
 * Analytics – revenue by type & payouts"): one dark card per gig that is over
 * and still owes its musicians, with who is owed what and "Mark all as paid".
 *
 * Admins only: the parent renders it for admins, and the fee rows behind
 * `gigs` (usePayoutsDue → bw_event_member_money) are every musician's only
 * for admins anyway.
 *
 * M1 (221): "Mark all as paid" goes through the function that keeps the
 * shares locked until the client has paid in full; a locked gig (`locked`,
 * admins only) says so instead of offering the button.
 *
 * 12-20 #175: the button never pays in one tap. It opens the gig's payout
 * sheet (who gets what, how and when, "Confirm and tell them"); the toast
 * after it has Undo, which takes back every payout that tap sent, the way
 * the gig's own undo does (bw_set_member_payout, paid = false).
 */
export const AnalyticsPayoutsCard: React.FC<{
  gigs: GigPayouts[];
  /** Sent, and the musician says it hasn't arrived: first, each with its gig to open. */
  notArrived?: AwaitingPayout[];
  onOpenPayouts?: (eventId: string) => void;
  people: Record<string, PayoutPerson>;
  /** Nothing above it asks for something: its first button is the lime one. */
  first?: boolean;
  /** No client owes: what is owed to musicians is the first thing on the page. */
  leads?: boolean;
  /** The page holds the sheet: the card changes place as the tablet is turned, what is typed stays. */
  page?: ReturnType<typeof usePayoutsSheet>;
}> = ({ gigs, notArrived = [], onOpenPayouts, people, first, leads, page }) => {
  const t = useT();
  const day = (iso: string) => dateName(new Date(iso), { month: 'short', day: 'numeric' });
  const own = usePayoutsSheet(gigs, people);
  const { ask, marking, shown, setShown } = page ?? own;
  const total = payoutsTotal(gigs);

  return (
    <section className="flex flex-col gap-3 min-w-0" data-testid="money-payouts" aria-label={t('You owe musicians')}>
      <MoneyHead title={t('You owe musicians')} total={total} rank={leads ? 1 : 2} />
      <ul className="rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
        {notArrived.map((p, i) => (
          <li key={`${p.eventId}:${p.userId}`} className="flex flex-col px-4 py-3 min-w-0" data-testid="payout-not-arrived">
            <span className="flex items-start gap-3 min-w-0">
              <span className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="flex items-center gap-2 bw-label-xs text-foreground">
                  <AlertTriangle aria-hidden className="w-3.5 h-3.5 shrink-0" />
                  {t('Says it hasn’t arrived · {date}', { date: day(p.flaggedAt || p.paidAt) })}
                </span>
                <span className={ROW_TITLE}>{people[p.userId]?.name ?? t('Member')}</span>
                <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {p.title || t('Untitled')} · {t('Sent {date}', { date: day(p.paidAt) })}
                </span>
              </span>
              <span className="shrink-0 pt-4 bw-label-md whitespace-nowrap tabular-nums">{gigMoney(p.fee, p.currency)}</span>
            </span>
            {onOpenPayouts && (
              <button
                type="button"
                onClick={() => onOpenPayouts(p.eventId)}
                aria-label={`${t('Open gig')}: ${p.title}`}
                className={cn(ACT, i === 0 && first ? ACT_FIRST : ACT_NEXT)}
              >
                {t('Open gig')}
              </button>
            )}
          </li>
        ))}
        {gigs.map((gig, gi) => {
          const open = shown === gig.eventId;
          const listId = `payouts-${gig.eventId}`;
          return (
            <li key={gig.eventId} className="flex flex-col px-4 py-3 min-w-0" aria-label={t('Payouts due · {title}', { title: gig.title })}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setShown(open ? null : gig.eventId)}
                className="w-full min-w-0 min-h-11 flex items-start gap-3 text-left rounded-[16px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                <span className="flex-1 min-w-0 flex flex-col gap-1">
                  <span className="flex items-baseline gap-2 bw-label-xs text-muted-foreground">
                    <span aria-hidden className="w-2 h-2 rounded-full shrink-0 bg-muted-foreground/60" />
                    {gig.locked ? t('Payouts locked') : t('Payouts due')}
                  </span>
                  <span className={cn(ROW_TITLE, 'line-clamp-2 [overflow-wrap:break-word]')}>{gig.title || t('Untitled')}</span>
                  <span className="bw-label-sm text-muted-foreground">
                    {gig.payouts.length === 1 ? t('{count} musician', { count: 1 }) : t('{count} musicians', { count: gig.payouts.length })}
                  </span>
                </span>
                <span className="shrink-0 flex items-center gap-1 pt-4">
                  <span className="bw-label-md whitespace-nowrap tabular-nums">{gigMoney(gig.total, gig.currency)}</span>
                  <ChevronDown className={cn('w-5 h-5 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
                </span>
              </button>
              {open && (
                <ul id={listId} className="mt-2 flex flex-col" aria-label={t('Who is owed')}>
                  {gig.payouts.map((p) => {
                    const who = people[p.userId];
                    return (
                      <li key={p.userId} className="flex items-center gap-3 py-2.5 min-w-0 border-t border-border">
                        <span className="w-8 h-8 rounded-full bg-background text-foreground flex items-center justify-center bw-label-xs shrink-0" aria-hidden>
                          {who?.initials ?? '?'}
                        </span>
                        <span className="bw-body-md flex-1 min-w-0 [overflow-wrap:anywhere]">
                          {who?.name ?? t('Member')}
                          {who?.instrument ? <span className="text-muted-foreground"> · {instrumentText(who.instrument)}</span> : null}
                        </span>
                        <span className="bw-label-md shrink-0 tabular-nums">{gigMoney(p.fee, gig.currency)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {gig.locked ? (
                <p className="mt-2 bw-body-sm text-muted-foreground" data-testid="shares-locked">
                  {t('The client hasn’t paid yet. Mark the payment, then pay the band.')}
                </p>
              ) : (
                <button
                  type="button"
                  disabled={marking !== null}
                  onClick={() => ask(gig.eventId)}
                  // D-5: since 221 a payout is sent until the musician taps Received. The app only records it.
                  aria-label={`${t('Mark as sent')}: ${gig.title}`}
                  className={cn(ACT, gi === 0 && first && notArrived.length === 0 ? ACT_FIRST : ACT_NEXT)}
                >
                  {t('Mark as sent')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!page && own.layer}
    </section>
  );
};
