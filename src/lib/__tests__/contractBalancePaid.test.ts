/** A contract written once the balance came in never asks for it; an older text that still does is flagged. */
import { describe, expect, it, vi } from 'vitest';
import { quoteContractTerms } from '@/lib/contractForm';
import { stillAsksPaid } from '@/lib/contractFacts';

vi.mock('@/lib/services/acceptedVersion', () => ({
  acceptedView: async () => ({ patch: {}, apart: [] }),
  readAcceptedVersions: async () => ({}),
}));

const quote = { currency: 'USD', total: 2000, depositRequired: true, depositPercentage: 30, eventDate: '2027-03-06', balanceDueDate: '2027-03-01' };
const paidRow = { price: 2000, deposit_paid: true, deposit_amount: 600, payment_status: 'paid' };

describe('a contract whose balance is paid', () => {
  it('says nothing is due when the gig is marked paid', async () => {
    const { acceptedTerms } = await import('@/lib/services/contractStart');
    const terms = await acceptedTerms(quote, paidRow);
    expect(terms.notes).not.toMatch(/is due|due on/);
    expect(terms.notes).toContain('$2,000');
  });

  it('with no deposit, says the fee is paid in full', async () => {
    const { acceptedTerms } = await import('@/lib/services/contractStart');
    const terms = await acceptedTerms({ ...quote, depositRequired: false, depositPercentage: 0 }, { price: 2000, payment_status: 'paid' });
    expect(terms.notes).toContain('Fee & payment: the fee is $2,000, paid in full.');
    expect(terms.notes).not.toMatch(/due on/);
  });

  it('flags a text written before the payment', async () => {
    const { acceptedTerms } = await import('@/lib/services/contractStart');
    for (const q of [quote, { ...quote, balanceDueDate: '' }, { ...quote, depositRequired: false, depositPercentage: 0 }]) {
      const before = quoteContractTerms(q);
      const after = await acceptedTerms(q, paidRow);
      expect(stillAsksPaid(before.notes, after)).toBe(true);
      expect(stillAsksPaid(after.notes, after)).toBe(false);
      expect(stillAsksPaid(before.notes, before)).toBe(false);
    }
  });

  it('still asks for the rest when only the deposit came in', async () => {
    const { acceptedTerms } = await import('@/lib/services/contractStart');
    const terms = await acceptedTerms(quote, { price: 2000, deposit_paid: true, deposit_amount: 600, payment_status: 'partial' });
    expect(terms.notes).toContain('$1,400');
    expect(terms.settled).toBeUndefined();
  });
});
