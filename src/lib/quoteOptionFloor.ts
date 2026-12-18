/**
 * Codex audit 12-17 (02 #7). When the client accepts an option, the server
 * (245) makes the option's all-in fee the quote's subtotal by moving the
 * lineup fee by the difference, and keeps the extras (travel, production,
 * added items). An option below those extras can't be honored: the lineup fee
 * stops at 0 and the accepted quote keeps the extras, a total the client never
 * saw. So an option's fee is never below the extras.
 */
import { roundPercent } from '@/lib/services/quoteMath';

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

/**
 * Codex delta 12-17 (B1): the index of the first option with no price (0, empty
 * or not a number), or -1. A client who accepted it would hold a $0 record
 * while the band's quote kept its own total, so it is never saved or sent
 * (the server refuses it too, 264).
 */
export function firstUnpricedOption(options: readonly { grossFee?: number | null }[]): number {
  return options.findIndex((o) => {
    const fee = Number(o.grossFee);
    return !Number.isFinite(fee) || cents(fee) <= 0;
  });
}

/**
 * Codex rev 2 #7: a saved proposal (the PDF's options and the client's page)
 * with an option that has no price is not sent as it is: the option stays on
 * the PDF and the page (dropping it from the page alone left the package for
 * the base quote), and the band enters its fee first. The index, or -1.
 */
export function unpricedProposalOption(quote: {
  includeProposalSummary?: boolean | null;
  quoteOptions?: readonly { grossFee?: number | null }[] | null;
}): number {
  const options = quote.includeProposalSummary ? quote.quoteOptions || [] : [];
  return options.length > 0 ? firstUnpricedOption(options) : -1;
}

/**
 * Run-4 #2: the index of the first option priced at another tax or deposit
 * rate than the quote's own (an older proposal, saved before VAT exempt, "no
 * deposit" or a new rate), or -1. The wizard prices every option at the
 * quote's rates (saving it again updates them); shared as it is, the client's
 * acceptance would drop the band's deposit or tax, so the server refuses it
 * (264) and the share sheet asks to save the quote first.
 */
export function outdatedProposalOption(quote: {
  includeProposalSummary?: boolean | null;
  vatExempt?: boolean | null;
  reverseCharge?: boolean | null;
  vatRate?: number | null;
  depositRequired?: boolean | null;
  depositPercentage?: number | null;
  quoteOptions?: readonly { vatRate?: number | null; depositPercentage?: number | null }[] | null;
}): number {
  const options = quote.includeProposalSummary ? quote.quoteOptions || [] : [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const vat = quote.vatExempt || quote.reverseCharge ? 0 : num(quote.vatRate);
  const dep = quote.depositRequired === false ? 0 : num(quote.depositPercentage);
  return options.findIndex((o) => {
    const ov = num(o.vatRate);
    const od = num(o.depositPercentage);
    return (vat !== null && ov !== null && roundPercent(ov, 3) !== roundPercent(vat, 3))
      || (dep !== null && od !== null && roundPercent(od, 2) !== roundPercent(dep, 2));
  });
}
