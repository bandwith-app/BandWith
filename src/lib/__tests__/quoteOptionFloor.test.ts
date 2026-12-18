/**
 * Codex audit 12-17 (02 #7): an all-in option below the quote's extras gives
 * two accepted totals (the page says $300, the server keeps the $500 of
 * extras). An option's fee is never below the extras.
 */
import { describe, expect, it } from 'vitest';
import { optionExtrasFloor, firstOptionBelowExtras, firstUnpricedOption, unpricedProposalOption, outdatedProposalOption } from '@/lib/quoteOptionFloor';

describe('quote option floor', () => {
  it('the extras are the subtotal above the lineup fee', () => {
    expect(optionExtrasFloor({ subtotal: 3100, lineupBase: 2600 })).toBe(500);
    expect(optionExtrasFloor({ subtotal: 2600, lineupBase: 2600 })).toBe(0);
    expect(optionExtrasFloor({ subtotal: 2599.995, lineupBase: 3000 })).toBe(0);
  });
  it('finds the first option priced below them', () => {
    const opts = [{ grossFee: 3600 }, { grossFee: 300 }, { grossFee: 200 }];
    expect(firstOptionBelowExtras(opts, 500)).toBe(1);
    expect(firstOptionBelowExtras(opts, 0)).toBe(-1);
    expect(firstOptionBelowExtras([{ grossFee: 500 }], 500)).toBe(-1);
  });
  it('an option left at 0 is not below the extras: it has no price (firstUnpricedOption)', () => {
    expect(firstOptionBelowExtras([{ grossFee: 0 }], 500)).toBe(-1);
  });
  // Codex delta 12-17 (B1): an option with no price is never saved or sent.
  it('finds the first option with no price: 0, empty or not a number', () => {
    expect(firstUnpricedOption([{ grossFee: 3600 }, { grossFee: 0 }])).toBe(1);
    expect(firstUnpricedOption([{ grossFee: 3600 }, { grossFee: null }])).toBe(1);
    expect(firstUnpricedOption([{ grossFee: Number.NaN }])).toBe(0);
    expect(firstUnpricedOption([{ grossFee: 0.001 }])).toBe(0);
    expect(firstUnpricedOption([{ grossFee: 3600 }, { grossFee: 4200 }])).toBe(-1);
    expect(firstUnpricedOption([])).toBe(-1);
  });
  // Codex rev 2 #7: a saved package with such an option is not sent.
  it('a package (the PDF shows its options) with an option that has no price', () => {
    expect(unpricedProposalOption({ includeProposalSummary: true, quoteOptions: [{ grossFee: 2500 }, { grossFee: 0 }] })).toBe(1);
    expect(unpricedProposalOption({ includeProposalSummary: true, quoteOptions: [{ grossFee: 0 }] })).toBe(0);
    expect(unpricedProposalOption({ includeProposalSummary: true, quoteOptions: [{ grossFee: 2500 }, { grossFee: 3100 }] })).toBe(-1);
    // Not a package: the options are neither on the PDF nor on the page.
    expect(unpricedProposalOption({ includeProposalSummary: false, quoteOptions: [{ grossFee: 0 }] })).toBe(-1);
    expect(unpricedProposalOption({ includeProposalSummary: true, quoteOptions: null })).toBe(-1);
  });
});

// Run-4 #2: options priced at other rates than the quote's own (an older proposal).
describe('outdatedProposalOption', () => {
  const o = (vatRate: number, depositPercentage: number) => ({ vatRate, depositPercentage });
  const q = { includeProposalSummary: true, vatRate: 8.875, depositPercentage: 30 };
  it('finds the option at another deposit or tax rate', () => {
    expect(outdatedProposalOption({ ...q, quoteOptions: [o(8.875, 30), o(8.875, 0)] })).toBe(1);
    expect(outdatedProposalOption({ ...q, quoteOptions: [o(10, 30)] })).toBe(0);
    expect(outdatedProposalOption({ ...q, vatExempt: true, quoteOptions: [o(8.875, 30)] })).toBe(0);
    expect(outdatedProposalOption({ ...q, depositRequired: false, quoteOptions: [o(8.875, 30)] })).toBe(0);
  });
  it('the same rates as kept (rounded), or no proposal: none', () => {
    expect(outdatedProposalOption({ ...q, quoteOptions: [o(8.8751, 30.001)] })).toBe(-1);
    expect(outdatedProposalOption({ ...q, vatExempt: true, depositRequired: false, quoteOptions: [o(0, 0)] })).toBe(-1);
    expect(outdatedProposalOption({ ...q, includeProposalSummary: false, quoteOptions: [o(0, 0)] })).toBe(-1);
    expect(outdatedProposalOption({ includeProposalSummary: true, quoteOptions: [o(0, 0)] })).toBe(-1);
  });
});
