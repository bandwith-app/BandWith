/**
 * Payment state of a past gig in the Past events archive.
 *
 * Two different payments, by the viewer's role in the gig's band:
 * - who manages the gig (band admin, or the owner of a personal gig) sees the
 *   client's payment to the band (`paymentStatus`, admin-only);
 * - a member sees their own payout (event_members.paid_at, own row from
 *   bw_event_member_money), when it is known. They never see the client's.
 */
import { inHandCents, paidInFull, type PaidGig } from '@/lib/paidAmount';

export type PastPayKind = 'client' | 'own';

export interface PastPayState {
  kind: PastPayKind;
  paid: boolean;
}

export interface PastPayEvent extends Pick<PaidGig, 'paidAmount' | 'paidLaterAmount' | 'keptAmount'> {
  eventId?: string;
  status?: string;
  paymentStatus?: string;
  /** The gig's fee as the card has it ("1500"). */
  price?: string;
}

/** Rehearsals, quotes and drafts are not billable; they never carry a payment state. */
export function isBillableEvent(e: PastPayEvent): boolean {
  const s = e.status?.toUpperCase();
  return s === 'CONFIRMED' || s === 'COMPLETED';
}

/**
 * `manages`: the viewer manages this gig. `ownPaid`: the viewer's payout, by
 * event id (absent = unknown). Null: no state to show.
 */
export function pastPayState(
  e: PastPayEvent,
  manages: boolean,
  ownPaid: Record<string, boolean>,
): PastPayState | null {
  if (!isBillableEvent(e)) return null;
  if (manages) {
    const paid = paidInFull({ ...e, fee: feeOf(e.price) });
    // No fee, nothing to pay: never "Client unpaid".
    return paid || feeOf(e.price) > 0 ? { kind: 'client', paid } : null;
  }
  if (!e.eventId || ownPaid[e.eventId] === undefined) return null;
  return { kind: 'own', paid: ownPaid[e.eventId] };
}

/** The kinds shown in a list: decides the filter's labels (none: no filter). */
export function pastPayKinds(states: ReadonlyArray<PastPayState | null>): PastPayKind | 'mixed' | null {
  const kinds = new Set(states.filter((s): s is PastPayState => !!s).map((s) => s.kind));
  if (kinds.size === 0) return null;
  if (kinds.size > 1) return 'mixed';
  return kinds.has('client') ? 'client' : 'own';
}

export interface PastMoneyEvent extends PastPayEvent {
  /** The gig was cancelled (its status shows as a draft): only what was received before counts. */
  cancelled?: boolean;
  date?: string;
  band_id?: string;
  currency?: string;
  depositAmount?: number;
  depositPaid?: boolean;
  /** What the band recorded as received for the deposit (183, quote_links); null/absent: none typed. */
  depositReceivedAmount?: number | null;
  /** What they paid besides it (quote_links.balance_sent), while the gig isn't marked paid. */
  otherReceivedAmount?: number | null;
}

export interface PastYearMoney {
  /** In the main currency (the band's on screen): what came in during the year. */
  received: number;
  /** Still to collect for the year's gigs and the earlier years' (review L8: a December gig still unpaid on January 1 stays). */
  toCollect: number;
  /** The viewer's own fees an admin closed without their "Received": in neither of the two above. */
  closed: number;
  /** Per other currency, never in the ones above (180). */
  otherReceived: Record<string, number>;
  otherToCollect: Record<string, number>;
  otherClosed: Record<string, number>;
}

const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);
const iso = (c?: string | null) => {
  const v = String(c ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(v) ? v : null;
};
const feeOf = (price?: string) => {
  const n = parseFloat(price?.replace(/[^0-9.]/g, '') || '0');
  return Number.isFinite(n) ? n : 0;
};

/**
 * Case 186: the money of the year's past gigs, split into what came in and
 * what is still to collect (no more "Earned" counting unpaid gigs).
 * - A gig the viewer manages (band admin, own personal gig): the client's
 *   payment, by the money overview's rule (moneyOverview.ts): the whole fee
 *   once the gig is paid, else the deposit received (the amount recorded as
 *   received, else the deposit asked; never more than the fee).
 * - Any other gig: the viewer's own fee, received once their payout is in
 *   (`ownPaid`) and they confirmed it (My money's rule, M1: `ownConfirmed`
 *   false = sent, not confirmed yet), else still to collect. One an admin
 *   closed (`ownClosed`) is neither: `closed`.
 * Received is the money that came in during `year`, on the day it was recorded,
 * upcoming and cancelled gigs included: what Analytics calls "Money in" and the
 * income export adds up (`clientReceived`, by band, from the money overview).
 * Where that is not known (a personal gig, a member's own fees, a failed read)
 * the gig's own date stands in for the day. A cancelled gig is never still to
 * collect: only what was received for it counts. Still to collect also has the
 * earlier years' gigs not paid yet (review L8).
 * Currency (180): a band gig is in its saved currency, else its band's; a
 * personal gig counts in the main one, as Home does (homeMoney.ts). Amounts
 * in another currency than `mainCurrency` are kept apart, per currency.
 */
export function pastYearMoney(
  events: ReadonlyArray<PastMoneyEvent>,
  opts: {
    year: string;
    manages: (e: PastMoneyEvent) => boolean;
    ownFee: Record<string, number>;
    ownPaid: Record<string, boolean>;
    /** The viewer's payout receipt where it was sent (false: not confirmed yet); absent: unknown, as sent = paid before 221. */
    ownConfirmed?: Record<string, boolean>;
    /** The viewer's payouts an admin closed without their "Received". */
    ownClosed?: Record<string, boolean>;
    /** What the clients paid in `year`, per currency, by band the viewer manages (receivedInYear); a band not in it: unknown. */
    clientReceived?: Record<string, Record<string, number>>;
    mainCurrency: string;
    bandCurrency?: (bandId: string) => string | null | undefined;
  },
): PastYearMoney {
  const main = iso(opts.mainCurrency);
  const acc = { received: 0, toCollect: 0, closed: 0 };
  const otherReceived: Record<string, number> = {};
  const otherToCollect: Record<string, number> = {};
  const otherClosed: Record<string, number> = {};
  for (const e of events) {
    const y = String(e.date ?? '').slice(0, 4);
    if (!(isBillableEvent(e) || e.cancelled) || !/^\d{4}$/.test(y) || y > opts.year) continue;
    const thisYear = y === opts.year;
    let fee: number;
    let got: number;
    let shut = 0;
    if (opts.manages(e)) {
      fee = cents(feeOf(e.price));
      const deposit = e.depositPaid ? cents(e.depositReceivedAmount ?? e.depositAmount) : 0;
      got = inHandCents({ ...e, fee: fee / 100 }, deposit);
      if (!e.cancelled && String(e.paymentStatus ?? '').toLowerCase() !== 'paid') got += Math.max(0, Math.min(cents(e.otherReceivedAmount), fee - got)); // the overview's rule (otherCents): what is in hand is never cut to the price
    } else {
      // My money lists no cancelled gig: neither does this.
      if (e.cancelled || !e.eventId || opts.ownFee[e.eventId] == null) continue;
      fee = cents(opts.ownFee[e.eventId]);
      got = opts.ownPaid[e.eventId] === true && opts.ownConfirmed?.[e.eventId] !== false ? fee : 0;
      if (got && opts.ownClosed?.[e.eventId]) [shut, got] = [got, 0];
    }
    const due = e.cancelled ? 0 : Math.max(0, fee - got - shut);
    // Counted with its band below, on the day it came in; else by the gig's year (an earlier one: only what is still due).
    const byDay = opts.manages(e) && !!e.band_id && !!opts.clientReceived?.[e.band_id];
    const received = thisYear && !byDay ? got : 0;
    const closed = thisYear ? shut : 0;
    const cur = e.band_id ? iso(e.currency) ?? iso(opts.bandCurrency?.(e.band_id)) ?? main : main;
    if (cur && main && cur !== main) {
      if (received) otherReceived[cur] = (otherReceived[cur] ?? 0) + received;
      if (due) otherToCollect[cur] = (otherToCollect[cur] ?? 0) + due;
      if (closed) otherClosed[cur] = (otherClosed[cur] ?? 0) + closed;
    } else {
      acc.received += received;
      acc.toCollect += due;
      acc.closed += closed;
    }
  }
  for (const byCurrency of Object.values(opts.clientReceived ?? {})) {
    for (const [code, amount] of Object.entries(byCurrency)) {
      const cur = iso(code) ?? main;
      if (cur && main && cur !== main) otherReceived[cur] = (otherReceived[cur] ?? 0) + cents(amount);
      else acc.received += cents(amount);
    }
  }
  const out = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).map(([k, c]) => [k, c / 100]));
  return { received: acc.received / 100, toCollect: acc.toCollect / 100, closed: acc.closed / 100, otherReceived: out(otherReceived), otherToCollect: out(otherToCollect), otherClosed: out(otherClosed) };
}
