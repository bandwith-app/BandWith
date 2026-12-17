/**
 * Codex audit 12-17 (02 #7): an all-in option below the quote's extras gives
 * two accepted totals (the page says $300, the server keeps the $500 of
 * extras). An option's fee is never below the extras.
 */
import { describe, expect, it } from 'vitest';
import { optionExtrasFloor, firstOptionBelowExtras, firstUnpricedOption } from '@/lib/quoteOptionFloor';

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
});
