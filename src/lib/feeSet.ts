/**
 * A gig's fee nobody typed is saved as 0, the same as one agreed at 0 (events.fee defaults to 0, and the
 * form writes an empty amount as 0). So 0 says "No fee set", never "$0" beside a loss as big as the payouts.
 * Later, not in 2.0: an empty amount saved as null tells the two apart; phones still on 1.1 can't read that yet.
 */
export type FeeState = 'set' | 'tbd' | 'none';

/** tbd: "Fee TBD", said on purpose (events.payment_status). none: nothing typed, or 0. Only 'set' has a band fund, a profit or a loss. */
export function feeState(fee: number | string | null | undefined, paymentStatus?: string | null): FeeState {
  if (paymentStatus === 'tbd') return 'tbd';
  // "1,800" and "$1,800" as well as 1800: any digit but 0 is an amount.
  return typeof fee === 'number' ? (fee > 0 ? 'set' : 'none') : /[1-9]/.test(fee ?? '') ? 'set' : 'none';
}
