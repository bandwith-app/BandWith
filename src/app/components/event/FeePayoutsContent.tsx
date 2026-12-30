import React from 'react';
import type { PaidGap } from '@/lib/paidAmount';
import { PERSON_NAME } from '@/app/components/home/HomeLabel';
import { AlertTriangle, ArrowUpRight, Check, FileText, Lock, Pencil, Plus, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { canCloseUnconfirmed, payoutState } from '@/lib/payouts';
import { isOwedPayout } from '@/lib/payoutsDue';
import { StatusDot } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { PaidBadge, memberRoleLabel, type ResolvedMember } from './parts';
import { useT } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { spot } from '@/lib/spotlight';
import type { FeeState } from '@/lib/feeSet';
import { differsFromAgreed, type AgreedAmount } from '@/lib/gigAmount';
import { isSettled, paidWords, type ClientPaid } from '@/app/components/money/clientPaid';
import type { GigExpense } from '@/lib/services/transactions';
import { onceWords, type CountedOnce } from '@/lib/moneyFlow';
import type { SubFee } from '@/lib/services/deputies';
import { useExpenseLabels } from './GigExpenseSheet';
import { usePayoutWords } from './payoutWords';
import { toLocalDateString } from '@/lib/dates';

/** Rows to read, with a line between them: a filled pill for each looked like a button. */
const LIST = 'flex flex-col rounded-[20px] bg-card divide-y divide-foreground/10 overflow-hidden';

/**
 * Fee & payouts sheet body (Figma 23:1104, "iPad · 03 Fee & payouts"):
 * admins see the band fee, what is still due and every musician with a
 * paid toggle; a member sees their own fee and whether it was paid.
 *
 * Plan F3: a paid musician reads "Paid · Zelle · Dec 6" (how and when, 207)
 * with the note under it; admins tap that line to correct it and reach the
 * statements from here. A member sees only their own line.
 *
 * M1 (221, `receiptsOn`): an admin has a "Pay" button per musician, off
 * while the shares are locked (the client has not paid in full: said to
 * admins only). Marked, a payout reads "Sent" until the musician taps
 * "Received"; only then it is "Paid". A database before 221 keeps the tick.
 * A payout sent 30 days ago and never confirmed gets "Close" for admins
 * (owner, 12-06); closed that way it is paid and says an admin closed it.
 */
export const FeePayoutsContent: React.FC<{
  isAdmin: boolean;
  feeLabel?: string;
  feeValue: string;
  /** Members who are paid out (declined members excluded). */
  members: ResolvedMember[];
  bandFund: number;
  bandFundPct: number | null;
  /** event_members.paid_at is available (057). */
  paidSupported: boolean;
  formatMoney: (n: number) => string;
  onEditFee?: () => void;
  /** Admins: mark one musician paid / not paid (093). */
  onSetPaid?: (userId: string, paid: boolean) => void;
  /** The musician whose toggle is being saved. */
  settingPaid?: string | null;
  /** Members: their own paid status (null: not paid yet; undefined: unknown). */
  ownPaidAt?: string | null;
  /** The gig is still ahead: not paid yet reads COMING UP, not OWED (D-7). */
  gigAhead?: boolean;
  /** Members: how and when they were paid (their own row only). */
  /** Whether the gig has a fee (lib/feeSet): without one there is no profit or loss. */
  feeState?: FeeState;
  ownPayout?: Pick<ResolvedMember, 'paidAt' | 'paidMethod' | 'paidOn' | 'paidNote' | 'receivedAt' | 'closedByAdmin' | 'feeNotRead'> | null;
  /** The database has receipts (221): "Pay", "Sent" and "Received". */
  receiptsOn?: boolean;
  /**
   * Admins: whether the client has paid, right under the fee. `onBalance` opens the final balance of
   * an accepted quote; with none, `onMarkPaid` and `onUndo` record it here. Absent: nothing to pay
   * (no fee set, or a gig that is not booked).
   */
  client?: {
    paid: boolean;
    onBalance?: () => void;
    onMarkPaid?: () => void;
    onUndo?: () => void;
    /** Marked paid, then the price changed (338): what was paid, and what is still to collect. */
    gap?: PaidGap | null;
    /** Called off: how much of it was kept, as an admin said; null: not answered. */
    kept?: number | null;
    /** Not marked paid, and a part of it came in (a deposit). */
    part?: { paid: number; rest: number } | null;
    /** A part of the money, with its amount: only where no quote records it. */
    onRecord?: () => void;
    /** The rest came in. */
    onRest?: () => void;
    /** More than the price is on record: opens "How much did the client pay?". */
    onHowMuch?: () => void;
    busy?: boolean;
    offline?: boolean;
  } | null;
  /** Admins: the client has not paid the gig in full, nobody can be paid yet. */
  locked?: boolean;
  /** The rows could not be read again: they stay, and nothing is paid or confirmed from them. */
  old?: boolean;
  /** The signed-in person: an admin confirms their own share from their row. */
  viewerId?: string | null;
  /** "Received" for the viewer's own payout. */
  onConfirmReceived?: () => void;
  confirming?: boolean;
  /** Admins: close a payout sent 30 days ago or more that the musician never confirmed. */
  onCloseUnconfirmed?: (userId: string) => void;
  /** The musician whose payout is being closed. */
  closing?: string | null;
  /** The moment the 30 days are counted to (now; fixed in tests). */
  now?: Date;
  /** Admins (254): musicians who said "I haven't received this", by user id. No Close while it stands. */
  flags?: Record<string, { flaggedAt: string | null; flagNote?: string | null }>;
  /** Admins: correct the method, date or note of a musician already paid. */
  onEditPayout?: (userId: string) => void;
  /** Admins: statement PDFs of the musicians. */
  onStatements?: () => void;
  error?: string | null;
  /** The fees are the copy kept on this device, read then (no signal). */
  savedAt?: number | null;
  /** The expenses were never read: said, and no band fund is told without them. */
  expensesUnread?: boolean;
  /** The expenses are the copy kept on this device, from then (no signal): one may be missing. */
  expensesSavedAt?: number | null;
  /** Admins, a gig whose quote the client accepted (F1): the agreed amount. */
  agreed?: AgreedAmount | null;
  /** The gig amount as a number, compared with `agreed`. */
  feeAmount?: number;
  /** Why the gig amount differs from the quote (from the internal notes). */
  feeNote?: string | null;
  /** Admins (plan F2): the gig's expenses, taken out of the band fund. */
  expenses?: GigExpense[];
  /** The ones that are a musician's pay already counted above, by id (onceOnGig): shown, never added. */
  countedOnce?: Record<string, CountedOnce>;
  /** Admins (audit 12-15 D-15): the subs booked for the gig, paid out of the band fee. */
  subs?: SubFee[];
  onAddExpense?: () => void;
  onDeleteExpense?: (id: string) => void;
  /** 185: tapping an expense opens it to correct. */
  onEditExpense?: (id: string) => void;
  /** The expense being deleted. */
  deletingExpense?: string | null;
  /** Review L6: a delete of an expense failed: what to say. */
  expenseError?: string | null;
}> = ({
  isAdmin,
  feeLabel,
  feeValue,
  members,
  bandFund,
  bandFundPct,
  paidSupported,
  formatMoney,
  onEditFee,
  feeState = 'set',
  onSetPaid,
  settingPaid,
  ownPaidAt,
  gigAhead,
  ownPayout,
  receiptsOn = false,
  client,
  locked = false,
  old = false,
  viewerId,
  onConfirmReceived,
  confirming,
  onCloseUnconfirmed,
  closing,
  now,
  flags,
  onEditPayout,
  onStatements,
  error,
  savedAt,
  expensesUnread = false,
  expensesSavedAt = null,
  agreed,
  feeAmount,
  feeNote,
  expenses = [],
  countedOnce = {},
  subs = [],
  onAddExpense,
  onDeleteExpense,
  onEditExpense,
  deletingExpense,
  expenseError,
}) => {
  const t = useT();
  // An amount left empty is saved as 0: the words, never "$0" or a minus before nothing.
  const noFee = <span className="bw-body-sm text-muted-foreground shrink-0">{t('No fee set')}</span>;
  const subsTotal = subs.reduce((n, s) => n + s.fee, 0);
  const expenseLabels = useExpenseLabels();
  // Review L8: ids for the kind and amount the expense button is described by.
  const rowIds = React.useId();
  const payoutWords = usePayoutWords();
  const ownPaidLine = !isAdmin && ownPayout ? payoutWords.line(ownPayout) : '';
  const expenseTotal = expenses.reduce((n, e) => n + (countedOnce[e.id] ? 0 : Number(e.amount) || 0), 0);
  // Received = the musician said so (before 221: marked by the admin). One an admin closed is not: nobody said it arrived.
  const paidCount = members.filter((m) => payoutState(m) === 'paid' && !m.closedByAdmin).length;
  // D-5: sent and waiting for "Received" is counted apart from confirmed.
  const sentCount = members.filter((m) => payoutState(m) === 'sent').length;
  const ownState = ownPayout ? payoutState(ownPayout) : null;
  const lockedNow = isAdmin && receiptsOn && locked;
  const at = now ?? new Date();
  // Someone's fee never loaded: no total and no count can be told.
  const someNotRead = members.some((m) => m.feeNotRead);
  // Who has no fee is owed nothing: in the list, never counted (Home's rule, isOwedPayout).
  const withShare = members.filter((m) => m.paidAt || m.feeNotRead || Number(m.fee) > 0);
  const due = withShare.filter((m) => !m.paidAt && (gigAhead || m.feeNotRead || isOwedPayout(m)));
  // Every share has left: nothing is locked any more, whatever the client still owes.
  const allSent = isAdmin && receiptsOn && paidSupported && withShare.length > 0 && !someNotRead && withShare.every((m) => m.paidAt);
  // "Mark all as sent" stands under the list (the gig page draws it): the page's one lime button.
  const allIsMain = isAdmin && paidSupported && due.length > 0 && !lockedNow && !gigAhead;
  const dueTotal = due.reduce((sum, m) => sum + (Number(m.fee) || 0), 0);
  // What there is to say of the client's money: paid, or a deposit over a price lowered since.
  const paid: ClientPaid | null = client && (client.paid || client.gap) ? { gap: client.gap ?? null, kept: client.kept ?? null } : null;
  return (
    <>
      <div className="flex items-end justify-between gap-3 pb-2">
        <div className="flex flex-col gap-1 min-w-0">
          {feeLabel && <span className="bw-label-sm">{feeLabel}</span>}
          <span role={ownPayout?.feeNotRead && feeValue === '-' ? 'img' : undefined} aria-label={ownPayout?.feeNotRead && feeValue === '-' ? t("Couldn't load this") : undefined} className={cn('tabular-nums', feeState === 'none' ? 'bw-h3' : 'bw-h1')}>{feeValue}</span>
        </div>
        {isAdmin && onEditFee && (feeState === 'none' ? (
          <PillButton variant="outline" size="md" fullWidth={false} className="shrink-0" icon={<Pencil className="w-4 h-4" />} onClick={onEditFee}>
            {t('Set the fee')}
          </PillButton>
        ) : (
          <IconButton label={t('Edit fee')} size="sm" icon={<Pencil />} onClick={onEditFee} />
        ))}
        {!isAdmin && paidSupported && !ownPayout?.feeNotRead && (ownPaidAt !== undefined || ownPayout) && (
          <PaidBadge paid={ownState ? ownState === 'paid' : !!ownPaidAt} sent={ownState === 'sent'} closed={!!ownPayout?.closedByAdmin} ahead={gigAhead} />
        )}
      </div>

      {isAdmin && agreed && feeAmount != null && feeAmount > 0 && (
        <div className="flex flex-col gap-1 -mt-1 pb-1" data-testid="fee-vs-quote">
          {differsFromAgreed(feeAmount, agreed) ? (
            <>
              <span className="bw-body-sm text-foreground">
                {t('Not the {total} the client accepted', { total: formatMoney(agreed.total) })}
                {agreed.ref ? ` · ${agreed.ref}` : ''}
              </span>
              {feeNote ? (
                <span className="bw-body-sm text-muted-foreground">{t('Why: {reason}', { reason: feeNote })}</span>
              ) : (
                onEditFee && (
                  <PillButton variant="outline" size="sm" fullWidth={false} className="self-start mt-1" onClick={onEditFee}>
                    {t('Match the quote or say why')}
                  </PillButton>
                )
              )}
            </>
          ) : (
            <span className="bw-body-sm text-muted-foreground">
              {agreed.ref ? t('As agreed · {ref}', { ref: agreed.ref }) : t('As agreed with the client')}
            </span>
          )}
        </div>
      )}

      {isAdmin && client && (
        <section className="flex flex-col gap-3 rounded-[20px] bg-card px-4 py-3" data-testid="client-payment" aria-label={t('The client')}>
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="flex flex-col gap-1 min-w-0">
              <span className="bw-label-xs text-muted-foreground">{t('The client')}</span>
              <span className="flex items-center gap-2 bw-label-md">
                <StatusDot tone={!paid ? 'wait' : isSettled(paid) ? 'yes' : paid.kept === 0 ? 'off' : 'wait'} />
                {paid ? paidWords(paid, formatMoney, t) : client.part ? t('{paid} paid, {rest} still to collect', { paid: formatMoney(client.part.paid), rest: formatMoney(client.part.rest) }) : t('Not paid yet')}
              </span>
              {!!client.gap && !client.gap.owed && (
                <span className="bw-body-sm text-muted-foreground">{t('{paid} was marked as paid, the price is now {price}.', { paid: formatMoney(client.gap.paid), price: formatMoney(client.gap.price) })}</span>
              )}
            </span>
            {client.onBalance ? (
              <PillButton variant={paid || gigAhead ? 'outline' : 'primary'} size="md" fullWidth={false} onClick={client.onBalance}>
                {paid && isSettled(paid) && paid.kept === null ? t('BALANCE · PAID') : t('FINAL BALANCE')}
                <ArrowUpRight className="w-4 h-4" aria-hidden />
              </PillButton>
            ) : client.paid ? (
              client.onUndo && (
                <PillButton variant="outline" size="md" fullWidth={false} disabled={client.offline} loading={client.busy} onClick={client.onUndo}>
                  {t('Undo')}
                </PillButton>
              )
            ) : (
              client.onMarkPaid && (
                <PillButton variant={paid || gigAhead ? 'outline' : 'primary'} size="md" fullWidth={false} disabled={client.offline} loading={client.busy} onClick={client.onMarkPaid}>
                  {t('Mark as paid')}
                </PillButton>
              )
            )}
          </span>
          {/* The price changed after the payment: the difference is said here until an admin answers. */}
          {(client.gap?.owed || client.gap?.unsettled) && (
            <PillButton variant={gigAhead ? 'outline' : 'primary'} size="md" fullWidth={false} disabled={client.offline} loading={client.busy} onClick={client.gap.owed ? client.onRest : client.onHowMuch}>
              {client.gap.owed ? t('Mark the rest as paid') : t('Say how much was paid')}
            </PillButton>
          )}
          {/* No quote to record it on: a part of the money, with its amount (F10). */}
          {client.onRecord && (
            <PillButton variant="outline" size="md" fullWidth={false} disabled={client.offline || client.busy} onClick={client.onRecord}>
              {t('Record a payment')}
            </PillButton>
          )}
          {client.offline && (!client.onBalance || client.gap) ? (
            <span className="bw-body-sm text-muted-foreground">{t('Needs internet: you’re offline.')}</span>
          ) : (
            lockedNow && !paid && !gigAhead && !allSent && withShare.length > 0 && (
              <span className="bw-body-sm text-muted-foreground">{t('The client hasn’t paid yet. Mark the payment, then pay the band.')}</span>
            )
          )}
        </section>
      )}

      {old && paidSupported && (
        <p role="status" className="bw-body-sm text-foreground" data-testid="payouts-old">
          {payoutWords.old}
        </p>
      )}

      {ownPaidLine && (
        <div className="flex flex-col gap-0.5 rounded-[20px] bg-card px-4 py-3" data-testid="own-payout" {...(viewerId ? spot('payout', viewerId) : {})}>
          <span className="bw-label-sm">{ownPaidLine}</span>
          {ownPayout?.paidNote && <span className="bw-body-sm text-muted-foreground break-words">{ownPayout.paidNote}</span>}
          {ownState === 'paid' && ownPayout?.closedByAdmin && <span className="bw-body-sm text-muted-foreground">{t('Closed by an admin, without “Received”')}</span>}
          {ownState === 'sent' && onConfirmReceived && (
            <div className="flex flex-col gap-2 pt-2">
              <PillButton data-spot-focus variant="primary" size="md" onClick={onConfirmReceived} disabled={old} loading={confirming} icon={<Check className="w-[18px] h-[18px]" />}>
                {t('Received')}
              </PillButton>
              <span className="bw-body-sm text-muted-foreground">{t('Tap when the money has arrived.')}</span>
            </div>
          )}
        </div>
      )}

      {allSent && (
        <div role="status" className="flex items-center gap-3 rounded-[20px] bg-card px-4 py-3" data-testid="shares-all-sent">
          <Check className="w-4 h-4 shrink-0" aria-hidden />
          <span className="bw-label-sm">{t('ALL SENT')}</span>
        </div>
      )}
      {lockedNow && gigAhead && !allSent && members.length > 0 && (
        <div className="flex items-start gap-3 rounded-[20px] border-[1.5px] border-foreground/30 px-4 py-3" data-testid="shares-locked">
          <Lock className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex flex-col gap-0.5 min-w-0">
            <span className="bw-label-sm">{t('SHARES LOCKED')}</span>
            <span className="bw-body-sm text-muted-foreground">{t('They unlock when the client has paid in full.')}</span>
          </span>
        </div>
      )}

      {isAdmin && paidSupported && members.length > 0 && dueTotal > 0 && !someNotRead && (
        <div className="flex items-center justify-between gap-3 rounded-[20px] px-4 py-3 bg-card" data-testid="payouts-total">
          <span className="bw-label-sm">{gigAhead ? `${t('COMING UP', { context: 'payouts' })} · ${due.length}` : t('PAYOUTS DUE · {count}', { count: due.length })}</span>
          <span className="bw-label-md tabular-nums">{formatMoney(dueTotal)}</span>
        </div>
      )}

      {isAdmin && members.length > 0 && (
        <div className="flex flex-col gap-2">
          {paidSupported && !someNotRead && withShare.length > 0 && (
            <span className="bw-label-xs text-muted-foreground pt-1">
              {receiptsOn
                ? // Nobody left to confirm: no "0 sent" under "All sent".
                  sentCount === 0 && paidCount > 0
                  ? t('MUSICIANS · {paid} RECEIVED OF {total}', { paid: paidCount, total: withShare.length })
                  : t('MUSICIANS · {sent} SENT · {paid} RECEIVED OF {total}', { sent: sentCount, paid: paidCount, total: withShare.length })
                : t('MUSICIANS · {paid} RECEIVED OF {total}', { paid: paidCount, total: withShare.length })}
            </span>
          )}
          <div className={LIST}>
          {members.map((m, idx) => {
            const paid = !!m.paidAt;
            const noShare = !paid && !m.feeNotRead && !(Number(m.fee) > 0);
            const canToggle = !noShare && paidSupported && !!onSetPaid && !!m.userId && !m.feeNotRead && !(lockedNow && !paid);
            const state = payoutState(m);
            // 221: who is still owed gets "Mark as sent"; the tick stays to undo a payout.
            // Until the client has paid there is nothing to press: names and amounts only.
            const payButton = receiptsOn && canToggle && !paid;
            const ownSent = receiptsOn && state === 'sent' && !!viewerId && m.userId === viewerId && !!onConfirmReceived;
            // 30 days with no "Received": the admin may close it (never their own: they confirm it).
            const flag = receiptsOn && state === 'sent' && m.userId ? flags?.[m.userId] : undefined;
            const flaggedAt = flag?.flaggedAt ?? null;
            // A musician who said it hasn't arrived is not closed as paid (the 30 days don't overrule them).
            const canClose = receiptsOn && !ownSent && !flaggedAt && !!onCloseUnconfirmed && !!m.userId && canCloseUnconfirmed(m, at);
            // "Paid · Zelle · Dec 6" takes the badge's place: how and when say more than PAID.
            const paidLine = paidSupported ? payoutWords.line(m) : '';
            return (
              <div key={m.userId || idx} {...(m.userId ? { ...spot('payout', m.userId), role: 'group', 'aria-label': m.name } : {})} className="flex flex-col gap-2 px-3 py-2.5 min-h-[56px] justify-center">
                {/* A long button (German) goes under the name, on the right: a name is never broken letter by letter. */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <div className="flex flex-1 items-center gap-3 min-w-[min(100%,8.5rem)]">
                    <span className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center bw-label-sm shrink-0">
                      {m.initials}
                    </span>
                    <span className="min-w-0 flex flex-col">
                      <span className={PERSON_NAME}>{m.name}</span>
                      <span className="bw-label-xs text-muted-foreground break-words">{memberRoleLabel(m.role, t)}</span>
                      {paidLine &&
                        (onEditPayout && m.userId && !old ? (
                          <button
                            type="button"
                            aria-label={t('Edit the payout of {name}', { name: m.name })}
                            onClick={() => onEditPayout(m.userId!)}
                            className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] flex items-center gap-2 text-left bw-body-sm text-muted-foreground cursor-pointer"
                          >
                            <span className="min-w-0 break-words">{paidLine}</span>
                            <Pencil className="w-3.5 h-3.5 shrink-0 text-foreground" aria-hidden />
                          </button>
                        ) : (
                          <span className="bw-body-sm text-muted-foreground break-words">{paidLine}</span>
                        ))}
                      {paidLine && m.paidNote && <span className="bw-body-sm text-muted-foreground break-words">{m.paidNote}</span>}
                      {receiptsOn && state === 'sent' && !ownSent && !canClose && !flaggedAt && <span className="bw-body-sm text-foreground">{t('Not received yet')}</span>}
                      {flaggedAt && (
                        <span className="bw-body-sm text-foreground break-words" data-testid="payout-flag">
                          {t('Says it hasn’t arrived · {date}', { date: payoutWords.day(toLocalDateString(new Date(flaggedAt))) })}
                          {flag?.flagNote ? ` · ${flag.flagNote}` : ''}
                        </span>
                      )}
                      {receiptsOn && state === 'paid' && m.closedByAdmin && (
                        <span className="bw-body-sm text-muted-foreground break-words">{t('Closed by an admin, without “Received”')}</span>
                      )}
                    </span>
                  </div>
                  <span className="flex items-center gap-2 shrink-0 ml-auto">
                    {!m.feeNotRead && (noShare ? noFee : <span className="bw-label-md">{formatMoney(m.fee)}</span>)}
                    {paidSupported && !noShare && !m.feeNotRead && !paidLine && !payButton && <PaidBadge paid={paid} ahead={gigAhead} toPay />}
                    {ownSent && (
                      // The one thing to do when nobody else waits for money; else "Mark all as sent" is, at the bottom.
                      <PillButton data-spot-focus variant={allIsMain ? 'outline' : 'primary'} size="sm" fullWidth={false} onClick={onConfirmReceived} disabled={old} loading={confirming}>
                        {t('Received')}
                      </PillButton>
                    )}
                    {payButton && (
                      <PillButton
                        // One at a time is the quieter way: "Mark all as sent" is the page's main button.
                        variant="outline"
                        size="sm"
                        fullWidth={false}
                        // No money moves in the app: the same words as "Mark all as sent".
                        aria-label={`${t('Mark as sent')}: ${m.name}`}
                        disabled={!!settingPaid || old}
                        onClick={() => {
                          haptic.tap();
                          onSetPaid!(m.userId!, true);
                        }}
                      >
                        {t('Mark as sent')}
                      </PillButton>
                    )}
                    {/* D-6: a marked payout has no one-tap undo (it would wipe the musician's "Received"): its line opens Payout details. */}
                    {canToggle && !payButton && !(paid && paidLine && onEditPayout) && (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={paid}
                        aria-label={t('Received: {title}', { title: m.name })}
                        disabled={!!settingPaid || old}
                        onClick={() => {
                          haptic.tap();
                          onSetPaid!(m.userId!, !paid);
                        }}
                        className={cn(
                          "relative after:absolute after:-inset-1.5 after:content-[''] w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60 active:scale-[var(--press-scale)]",
                          paid ? 'bg-foreground text-background' : 'border-[1.5px] border-foreground/40',
                        )}
                      >
                        {paid && <Check className="w-4 h-4" />}
                      </button>
                    )}
                  </span>
                </div>
                {/* 30 days with no "Received": its own line, so the words and the button fit a phone and the Duo's closed screen. */}
                {canClose && (
                  <div className="flex items-center justify-between gap-3 pl-11" data-testid="close-unconfirmed">
                    <span className="bw-body-sm text-foreground min-w-0">{t('No “Received” in 30 days')}</span>
                    <PillButton
                      variant="outline"
                      size="sm"
                      fullWidth={false}
                      className="shrink-0"
                      aria-label={t('Close the payout of {name}', { name: m.name })}
                      loading={closing === m.userId}
                      disabled={!!closing || !!settingPaid || old}
                      onClick={() => {
                        haptic.tap();
                        onCloseUnconfirmed!(m.userId!);
                      }}
                    >
                      {t('Close', { context: 'payout' })}
                    </PillButton>
                  </div>
                )}
              </div>
            );
          })}
          </div>
          {onStatements && (
            <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" icon={<FileText className="w-4 h-4" />} onClick={onStatements}>
              {t('Musician statements')}
            </PillButton>
          )}
        </div>
      )}

      {isAdmin && subs.length > 0 && (
        <div className="flex flex-col gap-2" data-testid="gig-subs">
          <span className="bw-label-xs text-muted-foreground pt-1">
            {[t('SUBS · {count}', { count: subs.length }), subsTotal > 0 && formatMoney(subsTotal)].filter(Boolean).join(' · ')}
          </span>
          <div className={LIST}>
          {subs.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 min-h-[56px]">
              <span className="min-w-0 flex flex-col">
                <span className={PERSON_NAME}>{s.name}</span>
                <span className="bw-body-sm text-muted-foreground break-words">{s.role ? t('Sub · {role}', { role: instrumentText(s.role) }) : t('Sub')}</span>
              </span>
              {s.fee > 0 ? <span className="bw-label-md tabular-nums shrink-0">−{formatMoney(s.fee)}</span> : noFee}
            </div>
          ))}
          </div>
          <p className="bw-body-sm text-muted-foreground">{t('Pay subs outside the app. Their fee comes out of the band fund.')}</p>
        </div>
      )}

      {isAdmin && (expenses.length > 0 || onAddExpense) && (
        <div className="flex flex-col gap-2" data-testid="gig-expenses">
          {expenses.length > 0 && (
            <span className="bw-label-xs text-muted-foreground pt-1">
              {t('EXPENSES · {count}', { count: expenses.length })} · {formatMoney(expenseTotal)}
            </span>
          )}
          {expenses.length > 0 && <div className={LIST}>
          {expenses.map((e) => {
            const kindId = `${rowIds}-${e.id}-kind`;
            const amountId = `${rowIds}-${e.id}-amount`;
            const onceId = `${rowIds}-${e.id}-once`;
            const once = countedOnce[e.id];
            const what = (
              <>
                <span className="min-w-0 flex flex-col text-left">
                  <span className="bw-label-sm break-words">{e.title}</span>
                  <span id={kindId} className="bw-body-sm text-muted-foreground break-words">
                    {e.distance != null && e.distance_unit
                      ? `${e.distance} ${e.distance_unit} × ${e.distance_rate}`
                      : expenseLabels[(e.category || 'OTHER').toUpperCase() as keyof typeof expenseLabels] ?? e.category}
                  </span>
                </span>
                <span id={amountId} className="bw-label-md tabular-nums shrink-0">{e.amount > 0 ? '−' : ''}{formatMoney(e.amount)}</span>
              </>
            );
            return (
            <div key={e.id} className="flex flex-col gap-1 pl-4 pr-2 py-2">
            <div className="flex items-center justify-between gap-2">
              {/* 185: the row opens the expense to correct it (amount, kind, description). */}
              {onEditExpense ? (
                <button
                  type="button"
                  aria-label={t('Edit {name}', { name: e.title })}
                  aria-describedby={`${kindId} ${amountId}${once ? ` ${onceId}` : ''}`}
                  onClick={() => onEditExpense(e.id)}
                  className="flex-1 min-w-0 flex items-center justify-between gap-3 min-h-11 cursor-pointer"
                >
                  {what}
                  <Pencil className="w-4 h-4 shrink-0" aria-hidden />
                </button>
              ) : (
                <span className="flex-1 min-w-0 flex items-center justify-between gap-3">{what}</span>
              )}
              <span className="flex items-center gap-2 shrink-0">
                {onDeleteExpense && (
                  <IconButton
                    label={t('Delete {name}', { name: e.title })}
                    variant="sheet"
                    size="sm"
                    icon={<X />}
                    disabled={deletingExpense === e.id}
                    onClick={() => {
                      haptic.tap();
                      onDeleteExpense(e.id);
                    }}
                  />
                )}
              </span>
            </div>
            {e.waiting && <p className="bw-body-sm">{t('Saved on this device, sent when you’re back online.')}</p>}
            {once && (
              <p id={onceId} className="bw-body-sm [overflow-wrap:anywhere]" data-testid="expense-once">{onceWords('expense', once)}</p>
            )}
            </div>
            );
          })}
          </div>}
          <SavedCopyLine savedAt={expensesSavedAt} />
          {expensesUnread && <p className="bw-body-sm text-muted-foreground">{t('Couldn’t load the expenses. They show up when you’re back online.')}</p>}
          {expenseError && (
            <p role="alert" className="bw-body-sm text-destructive">
              {expenseError}
            </p>
          )}
          {onAddExpense && (
            <PillButton variant="outline" size="sm" fullWidth={false} className="self-start" icon={<Plus className="w-4 h-4" />} onClick={onAddExpense}>
              {t('Add expense')}
            </PillButton>
          )}
        </div>
      )}

      {isAdmin && (feeState === 'set' || bandFund > 0) && (members.length > 0 || expenses.length > 0 || subs.length > 0) && bandFund !== 0 && !someNotRead && !expensesUnread && !expensesSavedAt && (
        <div
          className="flex items-center justify-between gap-3 px-1 py-2 min-h-12"
        >
          <span className="bw-label-sm flex items-center gap-2 min-w-0">
            {bandFund < 0 && <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />}
            {bandFund < 0 ? t('Band fund · loss') : bandFundPct != null ? t('Band fund ({pct}%)', { pct: bandFundPct }) : t('Band fund')}
          </span>
          <span className="bw-label-md shrink-0">{bandFund < 0 ? `−${formatMoney(-bandFund)}` : formatMoney(bandFund)}</span>
        </div>
      )}

      <SavedCopyLine savedAt={savedAt} />
      {error && (
        <p role="alert" className="bw-body-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
};
