/**
 * What the band reads after recording a client's answer, after "Revert to
 * quote", and when the client answers while the quote is open (12-20 #142,
 * #144, #145, #161). Pure: the screens pass their own t().
 */
import type { Quote } from '@/app/data/quotes';
import type { RevertRefusal, GigNotConfirmedReason } from '@/lib/services/quotes';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The two steps of "Accepted": the quote, then its gig (null: no gig yet). `reason`: why it can never be confirmed. */
export type GigStep = { eventId: string; confirmed: boolean; reason?: GigNotConfirmedReason } | null;

/** Why the quote's gig can't be confirmed (no "Try again" for these). */
export function gigReasonText(reason: GigNotConfirmedReason, t: T): string {
  switch (reason) {
    case 'cancelled':
      return t('The gig was cancelled, so it can’t be confirmed.');
    case 'played':
      return t('The gig was already played.');
    default:
      return t('The gig is not on hold any more, so it can’t be confirmed.');
  }
}

/** The message after Accepted / Declined: each step's result, never a gig confirmed that is not. */
export function outcomeMessage(outcome: 'ACCEPTED' | 'DECLINED', gig: GigStep, t: T): { message: string; type: 'success' | 'error' } {
  if (outcome === 'DECLINED') return { message: t('Marked as declined'), type: 'success' };
  if (!gig) return { message: t('Quote accepted. Next: create the gig.'), type: 'success' };
  if (gig.confirmed) return { message: t('Quote accepted. The gig is confirmed.'), type: 'success' };
  if (gig.reason) return { message: `${t('Quote accepted.')} ${gigReasonText(gig.reason, t)}`, type: 'error' };
  return { message: t('Quote accepted, but the gig is not confirmed yet.'), type: 'error' };
}

/** Why "Revert to quote" did nothing (294's reason). */
export function revertRefusalText(reason: RevertRefusal | undefined, t: T): string {
  switch (reason) {
    case 'deposit_paid':
      return t('Can’t go back: the deposit is already paid');
    case 'paid':
      return t('Can’t go back: the client already paid in full');
    case 'played':
      return t('Can’t go back: this gig was already played');
    case 'not_confirmed':
      return t('Can’t go back: it is not a confirmed gig any more. Close it and open it again.');
    default:
      return t('Can’t go back to a quote. Close it and open it again.');
  }
}

/** After "Revert to quote": the client's own yes on their page stays. */
export function revertDoneText(quoteKept: boolean | undefined, t: T): string {
  return quoteKept
    ? t('Back on hold. The client’s yes on their page stays: confirm it as a gig again when you’re ready.')
    : t('Back to a quote: confirm it as a gig again when the client says yes');
}

type Seen = Pick<Quote, 'status' | 'total' | 'clientName' | 'acceptedOptionId' | 'quoteOptions'>;

/**
 * 12-20 #145: the quote as the screen had it, and as it is now that the
 * client answered on their page. A message when the answer is news (a yes, a
 * no, an option chosen); `editing`: the band has it open in the editor.
 */
export function clientAnswerNotice(before: Seen, after: Seen, editing: boolean, t: T, money: (n: number) => string): string | null {
  const answered = after.status !== before.status && (after.status === 'ACCEPTED' || after.status === 'DECLINED');
  const optionChosen = !!after.acceptedOptionId && after.acceptedOptionId !== before.acceptedOptionId;
  if (!answered && !optionChosen) return null;
  const client = after.clientName || before.clientName || t('The client');
  const chosen = optionChosen ? after.quoteOptions?.find((o) => o.id === after.acceptedOptionId) : undefined;
  const option = chosen ? chosen.name || chosen.label || chosen.lineupLabel || null : null;
  const what =
    option
      ? t('{client} chose {option}', { client, option })
      : after.status === 'DECLINED'
        ? t('{client} declined the quote', { client })
        : t('{client} accepted the quote', { client });
  const totalChanged = (after.total || 0) !== (before.total || 0);
  if (editing) {
    return totalChanged
      ? t('{what} while you were editing. The total is now {total}: close the editor to see it.', { what, total: money(after.total || 0) })
      : t('{what} while you were editing: close the editor to see it.', { what });
  }
  return totalChanged ? t('{what}. The total is now {total}.', { what, total: money(after.total || 0) }) : what;
}
