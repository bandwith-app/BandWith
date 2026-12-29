/**
 * F2 (second walk): "$1,999" less "$1,300" read "$699.49". One rule for amounts written together (a gig's money, a
 * quote's breakdown, Money flow, a statement): cents on all of them when any has cents, on none otherwise; an amount's
 * own cents are never rounded away. What is added up is then what is read. Written by moneyWithCents.
 */
import { moneyWithCents } from './gigExpenses';

export const anyCents = (amounts: readonly (number | null | undefined)[]): boolean => amounts.some((n) => Math.round((Number(n) || 0) * 100) % 100 !== 0);

/** Writes any amount of the group; a minus comes before the symbol. */
export function moneyTogether(amounts: readonly (number | null | undefined)[], symbol: string, locale?: string): (n: number) => string {
  const cents = anyCents(amounts);
  return (n) => `${Math.round(n * 100) < 0 ? '−' : ''}${moneyWithCents(Math.abs(n), symbol, locale, cents)}`;
}
