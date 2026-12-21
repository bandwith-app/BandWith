import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Lock } from '@/app/components/icons';
import { DotText, PillButton } from '@/app/components/bw';
import { currencySymbol, money } from '@/lib/currency';
import { intlLocale, useT } from '@/lib/i18n';
import { moneyWithCents } from '@/lib/gigExpenses';
import { isSharesLocked, payEventMembers, setMemberPayout } from '@/lib/services/payouts';
import { PAYOUTS_CHANGED, type GigPayouts } from '@/lib/payoutsDue';
import { instrumentText } from '@/lib/instruments';
import { PayoutSheet } from '@/app/components/event/PayoutSheet';
import { showAppToast } from '@/lib/appToast';
import { todayLocal } from '@/lib/dates';
import type { PayoutDetails } from '@/lib/payouts';

/** Review 12-21: a gig saved in another currency reads its own (as Home's "Your turn"). */
const gigMoney = (n: number, currency?: string | null): string =>
  currency ? moneyWithCents(n, currencySymbol(currency), intlLocale()) : money(n, 'auto');

export interface PayoutPerson {
  name: string;
  initials: string;
  instrument?: string | null;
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
  people: Record<string, PayoutPerson>;
  /** "Mark all as paid" in the band's accent (Duo open trailing page). */
  accentButton?: boolean;
}> = ({ gigs, people, accentButton }) => {
  const t = useT();
  const [marking, setMarking] = useState<string | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const [refusedLocked, setRefusedLocked] = useState(false);
  // The gig whose "Mark all as sent" sheet is open.
  const [asking, setAsking] = useState<string | null>(null);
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

  return (
    <div className="flex flex-col gap-3">
      {gigs.map((gig, gi) => {
        const total = gigMoney(gig.total, gig.currency);
        return (
          <motion.section
            key={gig.eventId}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 + gi * 0.05 }}
            className="rounded-[24px] p-5 flex flex-col gap-4 bg-surface-inverse text-surface-inverse-foreground min-w-0"
            aria-label={t('Payouts due · {title}', { title: gig.title })}
          >
            <div className="flex flex-col gap-2 min-w-0">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <span className="bw-label-sm line-clamp-2 break-words min-w-0">
                  {t('Payouts due')}
                  {gig.title ? ` · ${gig.title}` : ''}
                </span>
                <span
                  className="shrink-0 min-w-6 h-6 px-2 rounded-full bg-accent text-accent-foreground bw-label-xs flex items-center justify-center"
                  aria-label={t('{count} pending', { count: gig.payouts.length })}
                >
                  {gig.payouts.length}
                </span>
              </div>
              <span className="text-accent">
                <DotText text={total} size={32} label={t('Total due: {amount}', { amount: total })} />
              </span>
            </div>

            <ul className="flex flex-col" aria-label={t('Who is owed')}>
              {gig.payouts.map((p) => {
                const who = people[p.userId];
                return (
                  <li
                    key={p.userId}
                    className="flex items-center gap-3 py-2.5 min-w-0 border-t border-white/10"
                  >
                    <span
                      className="w-8 h-8 rounded-full bg-background text-foreground flex items-center justify-center bw-label-xs shrink-0"
                      aria-hidden
                    >
                      {who?.initials ?? '?'}
                    </span>
                    <span className="bw-body-md flex-1 min-w-0 truncate">
                      {who?.name ?? t('Member')}
                      {who?.instrument ? <span className="opacity-60"> · {instrumentText(who.instrument)}</span> : null}
                    </span>
                    <span className="bw-label-md shrink-0 tabular-nums">{gigMoney(p.fee, gig.currency)}</span>
                  </li>
                );
              })}
            </ul>

            {gig.locked ? (
              <div className="flex items-start gap-3 rounded-[20px] border-[1.5px] border-white/25 px-4 py-3" data-testid="shares-locked">
                <Lock className="w-4 h-4 mt-0.5 shrink-0" />
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="bw-label-sm">{t('SHARES LOCKED')}</span>
                  <span className="bw-body-sm opacity-70">{t('They unlock when the client has paid in full.')}</span>
                </span>
              </div>
            ) : (
            <PillButton
              variant={accentButton ? 'primary' : 'white'}
              size="md"
              disabled={marking !== null && marking !== gig.eventId}
              loading={marking === gig.eventId}
              icon={<Check className="w-4 h-4" />}
              onClick={() => ask(gig.eventId)}
            >
              {/* D-5: since 221 a payout is sent until the musician taps Received. */}
              {t('Mark all as sent')}
            </PillButton>
            )}
          </motion.section>
        );
      })}
      {/* 12-20 #175: who gets what and when, before anyone is told. */}
      <PayoutSheet
        open={!!askingGig}
        onClose={() => setAsking(null)}
        who={askingGig ? t('{count} musicians', { count: askingGig.payouts.length }) : ''}
        amount={askingGig ? gigMoney(askingGig.total, askingGig.currency) : ''}
        lines={askingGig?.payouts.map((p) => ({ name: people[p.userId]?.name ?? t('Member'), amount: p.fee }))}
        formatAmount={(n) => gigMoney(n, askingGig?.currency)}
        today={todayLocal()}
        title={t('Mark as sent?')}
        confirmLabel={t('Confirm and tell them')}
        awaitsReceipt
        // UX audit 12-15 D-5: no one method is recorded for everyone.
        bulk
        onConfirm={(details) => askingGig && void markAll(askingGig.eventId, details)}
        saving={!!askingGig && marking === askingGig.eventId}
        error={
          askingGig && errorFor === askingGig.eventId
            ? refusedLocked
              ? t('The client has not paid this gig in full yet. The shares unlock when they have.')
              : t('Could not mark the payouts as paid. Try again.')
            : null
        }
      />
    </div>
  );
};
