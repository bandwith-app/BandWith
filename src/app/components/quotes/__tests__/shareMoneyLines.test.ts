/** F1 (second walk): the message that goes with the quote says what came in, not the deposit again. */
import { describe, expect, it } from 'vitest';
import { shareMoneyLines } from '../QuoteShareModal.parts';
import type { QuoteMoneyIn } from '@/lib/quoteMoneyIn';

const tr = (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k]));
const came = (over: Partial<QuoteMoneyIn>): QuoteMoneyIn => ({ state: 'part', deposit: 700, other: 0, left: 2500, dueDate: null, ...over });
const lines = (m: QuoteMoneyIn | null | undefined) => shareMoneyLines(tr as never, { percent: 30, amount: 960 }, m, (n) => `$${n.toLocaleString('en-US')}`, (d) => d).filter(Boolean);

describe('shareMoneyLines', () => {
  it('nothing in yet: the deposit asked', () => {
    expect(lines(null)).toEqual(['• Booking Deposit (30%): $960']);
    expect(lines(came({ state: 'open', deposit: 0 }))).toEqual(['• Booking Deposit (30%): $960']);
  });
  it('a deposit in: it and what is left, with its day', () => {
    expect(lines(came({ dueDate: '2027-02-10' }))).toEqual(['• Deposit received: $700', '• Balance $2,500 · By 2027-02-10']);
    expect(lines(came({ other: 300, left: 2200 }))).toEqual(['• Deposit received: $700', '• Already paid: $300', '• Balance $2,200']);
  });
  it('paid in full, or the gig off: nothing is asked', () => {
    expect(lines(came({ state: 'paid', left: 0 }))).toEqual(['• Paid in full']);
    expect(lines(came({ state: 'closed' }))).toEqual([]);
  });
  it('not read: no deposit is asked', () => expect(lines(undefined)).toEqual([]));
});
