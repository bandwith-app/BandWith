/**
 * F1 (second walk): the client's page asks for what is still to pay now, not for what was to pay when the page was sent.
 * Two things can come after it: a deposit recorded once the balance had gone out, and a gig marked paid with no
 * balance asked. No dependencies: the page is small, and the band's app reads the balance with the same rule.
 */
import type { ClientBalance, QuoteLinkView } from './types';

const cents = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: { amount: number }[]) => rows.reduce((n, r) => n + r.amount, 0);

/** The balance sent, less a deposit recorded since. `other` is on every balance from 185: without it, which lines are the deposit isn't known. */
export function balanceWithDeposit(b: ClientBalance, deposit: number | null | undefined, currency: string | null | undefined, label: string): ClientBalance {
  if (typeof b.other !== 'number' || !deposit || !(deposit > 0)) return b;
  if (currency && currency.toUpperCase() !== b.currency.toUpperCase()) return b;
  // It counted a deposit already: the one of the day it was sent.
  if (sum(b.received) - b.other > 0.005) return b;
  const amount = cents(Math.max(0, b.total - deposit - b.other));
  // Paid with another way of asking, or a page the band sent for less: never more than it asked.
  if (amount >= b.amount) return b;
  return { ...b, received: [{ label, amount: cents(deposit) }, ...b.received], amount, amountLabel: '' };
}

/** The page as it stands with everything the band recorded. */
export function withMoneyNow(v: QuoteLinkView, label: string): QuoteLinkView {
  if (v.status !== 'accepted' || v.called_off || v.balance_paid) return v;
  const total = v.quote?.total ?? 0;
  if (v.balance && v.balance.amount > 0) {
    const balance = v.deposit_paid ? balanceWithDeposit(v.balance, v.deposit_paid_amount, v.deposit_paid_currency, label) : v.balance;
    // The deposit covered all of it. The amount kept is only for the "paid" ticket, which shows the total.
    if (balance.amount <= 0) return { ...v, balance: { ...balance, amount: v.balance.amount }, balance_paid: true };
    return balance === v.balance ? v : { ...v, balance };
  }
  if (v.gig_paid !== 'full' || !(total > 0)) return v;
  const currency = v.quote.currency || 'EUR';
  const got = v.deposit_paid && (v.deposit_paid_currency || currency).toUpperCase() === currency.toUpperCase() ? v.deposit_paid_amount ?? 0 : 0;
  const received = got > 0 && got < total ? [{ label, amount: got }] : [];
  return {
    ...v,
    balance_paid: true,
    balance: { v: 1, currency, total, received, other: 0, amount: cents(total - sum(received)), amountLabel: '', dueDate: null, reference: '', bank: null, stripeUrl: null, cash: null, note: null },
  };
}

/** Something the client paid is recorded: a PDF drawn before it still asks for it. */
export const moneyCameIn = (v: QuoteLinkView): boolean => v.status === 'accepted' && !v.called_off && (!!v.balance_paid || !!v.gig_paid || !!v.other_paid || (!!v.deposit_paid && v.deposit_paid_amount !== 0));
