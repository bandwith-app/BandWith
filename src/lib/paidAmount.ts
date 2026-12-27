/**
 * What the client's money on a gig really is (338), beside the gig's price of now. One rule for the gig,
 * Money, the exports, Past events and the reminder:
 *   - marked paid with nothing on record (null; undefined: a database before 338): paid in full at its price;
 *   - less than the price was paid: the rest is still to collect;
 *   - more than the price is on record (a price typed wrong and put right after "Paid", one lowered or cleared): not
 *     settled until an admin says how much the client paid (`keptAmount`), and the price is what counts;
 *   - only a deposit came in, more than the price is now: not settled either, the same question;
 *   - after a cancelled gig, how much the band kept (`keptAmount`); not answered: all that came in.
 */
const cents = (v: unknown): number => Math.round((Number(v) || 0) * 100 + 1e-7);

export interface PaidGig {
  fee: unknown;
  paymentStatus?: string | null;
  /** The gig was called off: what came in is asked about on its own, the price says nothing any more. */
  cancelled?: boolean;
  /** events.paid_amount: all that had been paid, deposit included. */
  paidAmount?: number | null;
  /** events.paid_later_amount: the part of it that came after the day it was marked paid. */
  paidLaterAmount?: number | null;
  /** events.kept_amount: how much of the client's money the band has, as an admin said. */
  keptAmount?: number | null;
  /** The deposit received, as the quote recorded it or else the gig; null: none. */
  deposit?: number | null;
}

const isPaid = (g: PaidGig) => String(g.paymentStatus ?? '').toLowerCase() === 'paid';

/** What is on record as paid on a gig marked paid, in cents, whatever was kept of it; null: it isn't marked paid. */
export const paidCents = (g: PaidGig): number | null => (!isPaid(g) ? null : g.paidAmount == null ? cents(g.fee) : cents(g.paidAmount));

/** The client's money the band has, in cents: `deposit` is what came as one, in cents. */
export function inHandCents(g: PaidGig, deposit: number): number {
  const paid = paidCents(g);
  const got = paid ?? deposit;
  if (g.keptAmount != null) return Math.min(got, cents(g.keptAmount));
  return g.cancelled ? got : Math.min(got, cents(g.fee));
}

/** The gig's price now and the client's money the band has: what a receipt can say. */
export const inHand = (g: PaidGig): { price: number; paid: number } => ({ price: cents(g.fee) / 100, paid: inHandCents(g, cents(g.deposit)) / 100 });

/** The deposit a final balance takes off: what an admin said came in of it, while the gig isn't marked paid (342 counts the same). */
export const depositToCount = (deposit: number, g: { kept_amount?: number | null; payment_status?: string | null }): number =>
  g.kept_amount != null && String(g.payment_status ?? '').toLowerCase() !== 'paid' ? Math.min(deposit, g.kept_amount) : deposit;

/** What the client paid over the price and an admin said so: the band's too. 0 on a gig called off (KeptMoney says it). */
export const keptOverPrice = (g: PaidGig): number => (g.cancelled ? 0 : Math.max(0, inHandCents(g, cents(g.deposit)) - cents(g.fee)) / 100);

/**
 * The same money split by when it came: the deposit, the rest on the day the gig was marked paid, and what
 * came later. Money given back is taken from the last one first.
 */
export function moneyByMoment(g: PaidGig, deposit: number): { deposit: number; rest: number; later: number } {
  const paid = paidCents(g);
  const later = paid === null ? 0 : Math.min(paid, cents(g.paidLaterAmount));
  let left = inHandCents(g, deposit);
  const take = (c: number) => {
    const n = Math.max(0, Math.min(left, c));
    left -= n;
    return n;
  };
  const before = paid === null ? 0 : paid - later;
  const first = take(paid === null ? deposit : Math.min(deposit, before));
  return { deposit: first, rest: paid === null ? 0 : take(before - Math.min(deposit, before)), later: take(later) };
}

/** Marked paid, and nothing left to collect. */
export const paidInFull = (g: PaidGig): boolean => isPaid(g) && inHandCents(g, 0) >= cents(g.fee);

/** A gig marked paid whose price isn't what was paid. */
export interface PaidGap {
  paid: number;
  price: number;
  /** Still to collect; 0 when more than the price was paid. */
  owed: number;
  /** More than the price is on record and no admin has said yet how much the client paid. */
  unsettled: boolean;
  /** Only a deposit came in: the answer can't be more than that. */
  onlyDeposit?: true;
  /** `paid` is what an admin had said, and the price has gone under it. `most`: the deposit that had come in. */
  answered?: true;
  most?: number;
}

/** null: nothing to say. */
export function paidGap(g: PaidGig): PaidGap | null {
  const marked = paidCents(g);
  const price = cents(g.fee);
  if (g.cancelled) return null;
  const deposit = g.keptAmount == null ? cents(g.deposit) : 0;
  if (marked === null) {
    // `paidAmount` undefined: a database before 338 has nowhere to keep the answer.
    if (deposit <= price || g.paidAmount === undefined || String(g.paymentStatus ?? '').toLowerCase() === 'tbd') return null;
    return { paid: deposit / 100, price: price / 100, owed: 0, unsettled: true, onlyDeposit: true };
  }
  // Marked paid at a price under its deposit: the deposit is still what came in.
  const paid = deposit > price && g.paidAmount !== undefined ? Math.max(marked, deposit) : marked;
  const has = g.keptAmount == null ? paid : Math.min(paid, cents(g.keptAmount));
  if (has === price) return null;
  return { paid: has / 100, price: price / 100, owed: Math.max(0, price - has) / 100, unsettled: has > price && g.keptAmount == null };
}

/**
 * The price is under what an admin had said the client paid ("$500" of a deposit of $800, and the price is $400): asked
 * again when a price is saved. The answer counts until another one is saved: it is never taken away to ask.
 */
export function answeredGap(g: PaidGig): PaidGap | null {
  if (g.cancelled || g.keptAmount == null || cents(g.keptAmount) <= cents(g.fee)) return null;
  // No price yet: nothing to compare it with.
  if (String(g.paymentStatus ?? '').toLowerCase() === 'tbd') return null;
  const gap: PaidGap = { paid: cents(g.keptAmount) / 100, price: cents(g.fee) / 100, owed: 0, unsettled: true, answered: true };
  return paidCents(g) === null ? { ...gap, onlyDeposit: true, most: cents(g.deposit) / 100 } : gap;
}

/**
 * What an admin had said came in of the deposit, on a gig about to be marked not paid: what was in before the later
 * part. Null: nothing was said of it, or it was all of a deposit within the price.
 */
export function cameFirst(g: PaidGig): number | null {
  const later = cents(g.paidLaterAmount);
  if (g.keptAmount == null && !later) return null;
  const deposit = cents(g.deposit);
  const all = paidCents(g);
  const had = Math.min(all ?? Infinity, g.keptAmount == null ? Infinity : cents(g.keptAmount));
  const first = Math.min(deposit, Math.max(0, had - later));
  return first >= deposit && deposit <= cents(g.fee) ? null : first / 100;
}

/** The gig's columns once what was still to collect has come in: it counts on today, what came before stays on its day. */
export function restPaid(g: PaidGig): { paid_amount: number; paid_later_amount: number | null; kept_amount: null } {
  const { rest } = moneyByMoment(g, 0);
  const price = cents(g.fee);
  return { paid_amount: price / 100, paid_later_amount: price > rest ? (price - rest) / 100 : null, kept_amount: null };
}

/**
 * The columns once an admin says how much the client paid; over the price (or with a deposit over it, or over what
 * they say), `kept_amount` is what keeps the answer. Not marked paid yet: it stays so, only the answer is written.
 * What was given back comes off what came last, then off the deposit (moneyByMoment's order).
 */
export function saidPaid(g: PaidGig, amount: number): { paid_amount?: number; paid_later_amount?: number | null; kept_amount: number | null } {
  if (!isPaid(g)) return { kept_amount: amount };
  const said = cents(amount);
  const deposit = cents(g.deposit);
  const later = cents(g.paidLaterAmount);
  const back = Math.max(0, (paidCents(g) ?? 0) - said);
  return {
    paid_amount: amount,
    ...(later > 0 && back > 0 ? { paid_later_amount: Math.max(0, later - back) / 100 || null } : {}),
    kept_amount: Math.max(said, deposit) > cents(g.fee) || said < deposit ? amount : null,
  };
}

/** An amount as the database gives it: a number, null (nothing on record), or undefined (before 338). */
export const readAmount = (v: unknown): number | null | undefined => {
  if (v === undefined || v === null) return v;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : null;
};

/** The gig's own columns, as bw_event_private gives them, for the rules above. `onQuote`: the deposit its quote recorded as received. */
export const paidGigOf = (row: Record<string, unknown>, onQuote?: unknown): PaidGig => ({
  fee: row.fee,
  paymentStatus: row.payment_status as string | null,
  paidAmount: readAmount(row.paid_amount),
  paidLaterAmount: readAmount(row.paid_later_amount),
  keptAmount: readAmount(row.kept_amount),
  deposit: row.deposit_paid === true ? readAmount(onQuote) || readAmount(row.deposit_amount) : null,
});

/** Window event: a gig's price was saved. If it was paid already, the app asks what the difference is. */
export const PRICE_SAVED = 'bw:gig-price-saved';
export const tellPriceSaved = (eventId: string): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PRICE_SAVED, { detail: { eventId } }));
};
