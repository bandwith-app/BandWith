import { inHandCents, paidCents, paidGap, type PaidGap, type PaidGig } from '@/lib/paidAmount';

/** What "Paid" means on this gig, the same on the gig, its quote and the final balance. */
export interface ClientPaid {
  /** Its price changed after the payment (338). */
  gap: PaidGap | null;
  /** Called off, and an admin said how much was kept; null: not called off, or not answered yet. */
  kept: number | null;
}

/** Null: not marked paid. A database before 338 has no amounts: paid, as it says. */
export function clientPaidOf(g: PaidGig): ClientPaid | null {
  if (paidCents(g) === null) return null;
  if (g.paidAmount === undefined) return { gap: null, kept: null };
  return { gap: paidGap(g), kept: g.cancelled && g.keptAmount != null ? inHandCents(g, 0) / 100 : null };
}

/** The green dot and the check: the money is here, and there is nothing left to say about it. */
export const isSettled = (p: ClientPaid): boolean => !p.gap?.owed && !p.gap?.unsettled && p.kept !== 0;

export const paidWords = (p: ClientPaid, money: (n: number) => string, t: (s: string, vars?: Record<string, string | number>) => string): string =>
  p.gap?.owed
    ? t('{paid} paid, {rest} still to collect', { paid: money(p.gap.paid), rest: money(p.gap.owed) })
    : p.gap?.unsettled
      ? t('Not settled')
      : p.kept === null
        ? t('Paid')
        : p.kept > 0
          ? t('You kept {amount}.', { amount: money(p.kept) })
          : t('You kept nothing.');
