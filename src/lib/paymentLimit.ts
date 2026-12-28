/**
 * How much more than the price a payment may say (352, F11). Over it is asked about, since tips and extra hours are real;
 * twice the price, or 500 over a small one, is a slip of the keys ($10,500 for $1,050) and isn't recorded.
 */
export type PaymentOver = 'over' | 'far' | null;

const cents = (n: number) => Math.round((Number(n) || 0) * 100);

/** The most a payment may bring the money in to; undefined: no price to compare it with. */
export const mostPaid = (price: number): number | undefined => (cents(price) > 0 ? Math.max(cents(price) * 2, cents(price) + 50_000) / 100 : undefined);

/** No price: nothing to compare it with. */
export function paymentOver(price: number, amount: number | null): PaymentOver {
  const p = cents(price);
  const a = cents(amount ?? 0);
  if (p <= 0 || a <= p) return null;
  return a > cents(mostPaid(price)!) ? 'far' : 'over';
}
