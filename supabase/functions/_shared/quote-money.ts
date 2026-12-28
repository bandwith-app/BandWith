// What the client of an accepted quote paid and what is left, from what their page reads (bw_quote_link_view). One
// reading for the page (src/quote) and for the emails: with two, the email of a change took the balance of the old total
// off the new one. No dependencies: the page is small.

export interface PaidAndLeft {
  total: number;
  paid: number;
  /** Of it, what isn't the deposit. */
  other: number;
  left: number;
  currency: string;
  /** YYYY-MM-DD: the day of the balance they were asked at this total; null: none was. */
  dueDate: string | null;
}

const cents = (n: number) => Math.round(n * 100) / 100;

const plusDays = (ymd: string, days: number): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The day to pay a balance by, when its gig goes from one day to another (bw_balance_day_moved in 352 is the same rule).
 * The gig's own day, or 7 or 14 days after it (the sheet's three), goes with it. A day picked by hand stays; before the
 * gig, and now after it: the gig's. Never a day already past.
 */
export function dueDayMoved(due: string | null, from: string | null | undefined, to: string | null | undefined, today = localDay()): string | null {
  if (!due || !from || !to || from === to) return due;
  const after = [0, 7, 14].find((n) => plusDays(from, n) === due);
  const next = after !== undefined ? plusDays(to, after) : due < from && due > to ? to : due;
  return next !== due && next < today ? today : next;
}

/**
 * `change`: at the total of the change they are asked about, not at the one they accepted.
 * "unsaid": something came in, or could have, and the amounts don't say what is left: no sum is named.
 */
export function paidAndLeft(view: unknown, opts: { change?: boolean } = {}): PaidAndLeft | "unsaid" {
  // deno-lint-ignore no-explicit-any
  const v = view as Record<string, any> | null;
  if (!v || typeof v !== "object" || v.status !== "accepted" || v.called_off === true) return "unsaid";
  const b = v.balance && Number(v.balance.amount) > 0 ? v.balance : null;
  const agreed = Number(b?.total ?? v.quote?.total) || 0;
  const currency = String(b?.currency || v.quote?.currency || "EUR").toUpperCase();
  const asked = opts.change && v.change?.status === "asked" ? v.change.quote : null;
  // The same price as accepted: the balance's own total, which can be the gig's.
  const moved = !!asked && cents(Number(asked.total) || 0) !== cents(Number(v.quote?.total) || 0);
  const total = moved ? Number(asked.total) || 0 : agreed;
  if (!(total > 0) || (moved && String(asked.currency || currency).toUpperCase() !== currency)) return "unsaid";
  const day = !moved && typeof b?.dueDate === "string" ? b.dueDate : null;
  const say = (paid: number, other: number): PaidAndLeft => ({
    total, paid: cents(paid), other: cents(other), left: cents(Math.max(0, total - paid)), currency,
    dueDate: asked ? dueDayMoved(day, v.quote?.date, asked.date) : day,
  });
  const same = String(v.deposit_paid_currency || currency).toUpperCase() === currency;
  const deposit = v.deposit_paid === true ? Number(v.deposit_paid_amount ?? NaN) : 0;
  if (v.balance_paid === true || v.gig_paid === "full") return say(agreed, agreed - (same && deposit > 0 ? Math.min(deposit, agreed) : 0));
  if (v.gig_paid) return "unsaid";
  if (!Number.isFinite(deposit) || (deposit > 0 && !same)) return "unsaid";
  if (!b) {
    // 352: paid besides the deposit, on a balance that is to be asked again.
    const other = Math.max(0, Number(v.other_paid) || 0);
    return say(Math.min(deposit + other, total), other);
  }
  const counted = (Array.isArray(b.received) ? b.received : []).reduce((sum: number, r: { amount?: unknown }) => sum + (Number(r?.amount) || 0), 0);
  // The deposit it was sent with, or the one recorded since.
  const since = typeof b.other === "number" && counted - b.other <= 0.005;
  const paid = Math.min(since ? deposit + counted : Math.max(counted, deposit), total);
  return say(paid, typeof b.other === "number" ? b.other : Math.max(0, paid - deposit));
}
