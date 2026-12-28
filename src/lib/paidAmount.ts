import { isCancelledStatus } from './eventStatus';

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
  /** What they paid besides the deposit, as the balance they were asked says; counted while the gig isn't marked paid. */
  other?: number | null;
  /** Called off: what had come in of that deposit, when it was less (cameInOf). */
  cameIn?: CameIn | null;
  /** The price an admin last said "the client paid" at. */
  saidAt?: number | null;
}

/** Two lines of events.internal_notes (admins only, 078; not translated: they are data), as gigAmount's fee note. */
const CAME_IN = 'Came in of the deposit: ';
const SAID_AT = 'Payment answered at the price of: ';
const lineOf = (notes: unknown, mark: string): string | null =>
  String(notes ?? '').split('\n').reverse().find((l) => l.startsWith(mark))?.slice(mark.length).trim() || null;
const withLine = (notes: unknown, mark: string, value: string | null): string | null => {
  const others = String(notes ?? '').split('\n').filter((l) => !l.startsWith(mark)).join('\n').trimEnd();
  return (value === null ? others : `${others ? `${others}\n` : ''}${mark}${value}`) || null;
};
const amountIn = (line: string | null): number | null => {
  const n = line === null ? NaN : Number.parseFloat(line);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * What had come in of the deposit when the gig was called off ("$500 of $800"), and what the band kept of it, are two
 * facts: `kept_amount` is the one that counts (all that came in until it is answered), this is the other.
 * `open`: nobody has said yet how much was kept.
 */
export interface CameIn {
  amount: number;
  open: boolean;
}
export function cameInOf(notes: unknown): CameIn | null {
  const line = lineOf(notes, CAME_IN);
  const amount = amountIn(line);
  return amount === null ? null : { amount, open: !line!.endsWith('kept said') };
}
/** The internal notes with that line (null: without it); the other notes stay as they were. */
export const withCameIn = (notes: unknown, v: CameIn | null): string | null => withLine(notes, CAME_IN, v && `${v.amount}${v.open ? '' : ', kept said'}`);
/** The internal notes with the price an answer was given at: at that price, or a higher one, it isn't asked again on any device. */
export const withSaidAt = (notes: unknown, price: number): string | null => withLine(notes, SAID_AT, String(price));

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

/**
 * What really came in of the deposit: less than it when an admin said so. While the gig is on it is 342's sum for the
 * client's page; called off, `keptAmount` is what the band kept, and what had come in is `cameIn`.
 */
export function depositCameIn(g: PaidGig): number {
  const deposit = cents(g.deposit);
  const paid = paidCents(g);
  const later = cents(g.paidLaterAmount);
  const before = paid !== null && (g.cancelled ? g.paidAmount != null : g.keptAmount != null || later > 0) ? paid - later : Infinity;
  // More than it was kept: the line is of an older time.
  const noted = g.cancelled && paid === null && g.cameIn && g.keptAmount != null && cents(g.keptAmount) <= cents(g.cameIn.amount) ? cents(g.cameIn.amount) : Infinity;
  const kept = g.cancelled || g.keptAmount == null ? Infinity : cents(g.keptAmount);
  return Math.max(0, Math.min(deposit, before, noted, kept)) / 100;
}

/** The same, for a deposit received on a gig as the database gives it. */
export const depositToCount = (deposit: number, row: object): number =>
  depositCameIn({ ...paidGigOf(row as Record<string, unknown>), deposit, cancelled: isCancelledStatus((row as { status?: string | null }).status) });

/** Called off: how much the band kept, as an admin said; null: not said yet (what had come in is what counts). */
export const keptSaid = (g: PaidGig): number | null =>
  g.keptAmount == null || (g.cancelled && paidCents(g) === null && g.cameIn?.open && cents(g.cameIn.amount) === cents(g.keptAmount)) ? null : g.keptAmount;

/** An admin said how much the client paid. */
const paidSaid = (g: PaidGig): boolean => g.keptAmount != null || g.saidAt != null;

/**
 * Marked paid at a price under the balance the client was asked, and nobody has said what came in: the app asks, once,
 * between the two. Null: said, or nothing to ask.
 */
export function unsaidUnder(total: number, g: PaidGig): PaidGap | null {
  const price = cents(g.fee);
  const recorded = g.paidAmount == null ? null : paidCents(g);
  if (g.cancelled || recorded === null || recorded !== price || price <= 0 || price >= cents(total) || paidSaid(g)) return null;
  return { paid: cents(total) / 100, price: price / 100, owed: 0, unsettled: true };
}

/** `due` null: nothing is asked any more (called off), so no balance is said. */
export type Receipt = { total: number; paid: number; due: number | null } | { none: 'unsettled' | 'calledOff' | 'currency' };

/**
 * What a receipt of the balance says: the total the client accepted (`total`, the balance's own), what they paid, the
 * rest. A price lowered since is the total only once an admin said what came in (`keptAmount`, `saidAt`): a gig marked
 * paid records its price, by 1.1.0 also when the client had paid the whole balance.
 * No right figure to print: none, and why.
 */
export function receiptMoney(total: number, g: PaidGig, sameCurrency = true): Receipt {
  const agreed = cents(total);
  const price = cents(g.fee);
  // Nothing on record (no price, a database before 338): the balance was marked as received, all of it.
  const recorded = paidCents(g) === null || g.paidAmount == null ? null : cents(g.paidAmount);
  const full = recorded ?? agreed;
  const got = g.keptAmount == null ? full : Math.min(full, cents(g.keptAmount));
  const back = got < full || (!sameCurrency && recorded === null && g.keptAmount != null);
  if (g.cancelled && back) return { none: 'calledOff' };
  // The gig's figures are in another currency than the balance: they only say whether all of it came in.
  if (!sameCurrency) return back || (recorded !== null && recorded < price) ? { none: 'currency' } : { total: agreed / 100, paid: agreed / 100, due: 0 };
  if (got >= agreed) return { total: agreed / 100, paid: got / 100, due: 0 };
  if (g.cancelled) return { total: agreed / 100, paid: got / 100, due: null };
  if (price > 0 && price < agreed && !paidSaid(g)) return { none: 'unsettled' };
  const of = price > 0 && price < agreed ? Math.max(price, got) : agreed;
  return { total: of / 100, paid: got / 100, due: (of - got) / 100 };
}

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
  // Said at this price, or at a lower one: only a price that goes further under it is a new question.
  if (g.saidAt != null && cents(g.fee) >= cents(g.saidAt)) return null;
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
  // Called off since: the answer was put aside, how much was kept is another one.
  const noted = g.cancelled && g.cameIn ? cents(g.cameIn.amount) : Infinity;
  if (g.keptAmount == null && !later && noted === Infinity) return null;
  const deposit = cents(g.deposit);
  const kept = g.keptAmount == null ? Infinity : cents(g.keptAmount);
  const first = Math.min(deposit, Math.max(0, (paidCents(g) ?? Infinity) - later), noted, kept);
  // All of it: an answer only if somebody gave it, and the price is under it.
  return first >= deposit && (g.keptAmount == null || deposit <= cents(g.fee)) ? null : first / 100;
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

/** What has come in so far, whatever the price says now: the deposit, and what was paid besides it, while the gig isn't marked paid. */
export function cameInSoFar(g: PaidGig): number {
  const paid = paidCents(g);
  if (paid === null) return (cents(depositCameIn(g)) + (g.cancelled ? 0 : cents(g.other))) / 100;
  return (g.keptAmount == null ? paid : Math.min(paid, cents(g.keptAmount))) / 100;
}

/**
 * The columns once a part of the money comes in on a gig with no quote (F10). Under the price it is what a deposit is:
 * received, the rest still to collect (a second part adds to it, on the day of the first). The price reached, the gig is
 * paid today and the deposit keeps its day. Already marked paid with a rest to collect: it came later.
 */
export function paymentIn(g: PaidGig, amount: number): Record<string, unknown> {
  const price = cents(g.fee);
  const had = cents(cameInSoFar(g));
  const total = had + cents(amount);
  const over = total > price ? total / 100 : null;
  if (isPaid(g)) return { paid_amount: total / 100, paid_later_amount: (cents(g.paidLaterAmount) + cents(amount)) / 100, kept_amount: over };
  if (total < price) return { deposit_amount: total / 100, deposit_paid: true, payment_status: 'partial', kept_amount: null };
  return {
    payment_status: 'paid', paid_amount: total / 100, kept_amount: over,
    // Less than the deposit on record had come in: what comes now isn't part of it.
    ...(had > 0 && had < cents(g.deposit) ? { paid_later_amount: cents(amount) / 100 } : {}),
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
  cameIn: cameInOf(row.internal_notes),
  saidAt: amountIn(lineOf(row.internal_notes, SAID_AT)),
});

/** Window event: a gig's price was saved. If it was paid already, the app asks what the difference is. */
export const PRICE_SAVED = 'bw:gig-price-saved';
export const tellPriceSaved = (eventId: string): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(PRICE_SAVED, { detail: { eventId } }));
};
