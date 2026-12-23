import type { MoneyFlow } from '@/lib/moneyFlow';

/** Money flow's numbers for a test: what came in and went out, and whatever else it needs. */
export const moneyFlowOf = (moneyIn: number, moneyOut: number, over: Partial<MoneyFlow> = {}): MoneyFlow => ({
  year: 2026, in: moneyIn, out: moneyOut, left: moneyIn - moneyOut, sent: 0, months: {}, approx: false, others: [], once: {}, check: [], ...over,
});
