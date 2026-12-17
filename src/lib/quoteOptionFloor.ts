/**
 * Codex audit 12-17 (02 #7). When the client accepts an option, the server
 * (245) makes the option's all-in fee the quote's subtotal by moving the
 * lineup fee by the difference, and keeps the extras (travel, production,
 * added items). An option below those extras can't be honored: the lineup fee
 * stops at 0 and the accepted quote keeps the extras, a total the client never
 * saw. So an option's fee is never below the extras.
 */
const cents = (n: number) => Math.round(n * 100) / 100;

/** What every option includes on top of the lineup: the quote's subtotal above its lineup fee. */
export function optionExtrasFloor(q: { subtotal: number; lineupBase: number }): number {
  return Math.max(0, cents((Number(q.subtotal) || 0) - (Number(q.lineupBase) || 0)));
}

/** The index of the first option priced below the extras, or -1. An option at 0 has no price yet. */
export function firstOptionBelowExtras(options: readonly { grossFee: number }[], extras: number): number {
  if (!(extras > 0)) return -1;
  return options.findIndex((o) => {
    const fee = Number(o.grossFee) || 0;
    return fee > 0 && cents(fee) < cents(extras);
  });
}
