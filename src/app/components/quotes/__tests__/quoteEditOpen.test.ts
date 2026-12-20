import { describe, expect, it } from 'vitest';
import { openedCharges, quoteAsOpened, quoteValidUntil } from '../quoteEditOpen';

// Urgent 12-20 #295 and #125: how a saved quote opens in the editor.

describe('openedCharges (#295): a stored fee is a billed fee', () => {
  it('a fee saved with its "included" flag on opens as billed separately', () => {
    expect(openedCharges({ soundIncluded: true, soundFee: 900 })).toEqual({ soundIncluded: false });
    expect(openedCharges({ soundFee: 900, productionTier: 'none' })).toEqual({ soundIncluded: false, productionTier: 'standard' });
    expect(openedCharges({ travelIncluded: true, travelFee: 120 })).toEqual({ travelIncluded: false, travelMode: 'separate' });
    expect(openedCharges({ accommodationNeeded: false, accommodationFee: 300 })).toEqual({ accommodationNeeded: true, accommodationMode: 'separate' });
    expect(openedCharges({ mealsIncluded: true, mealsFee: 60, lightsIncluded: true, lightsFee: 150, backlineIncluded: true, backlineFee: 80 })).toEqual({
      mealsIncluded: false,
      lightsIncluded: false,
      backlineIncluded: false,
    });
  });

  it('nothing changes for fees of 0 (included, or a quote made in today’s editor)', () => {
    expect(openedCharges({ soundIncluded: true, soundFee: 0, productionTier: 'pro', travelMode: 'included', travelFee: 0 })).toEqual({});
  });

  it('only a saved quote is adjusted; a new one opens as given', () => {
    expect(quoteAsOpened({ soundIncluded: true, soundFee: 900 })).toEqual({ soundIncluded: true, soundFee: 900 });
    expect(quoteAsOpened({ id: 'q1', soundIncluded: true, soundFee: 900 })).toMatchObject({ id: 'q1', soundIncluded: false, soundFee: 900 });
    expect(quoteAsOpened(undefined)).toBeUndefined();
  });
});

describe('quoteValidUntil (#125)', () => {
  const today = new Date(2026, 11, 20, 12);
  it('a saved date stays until a validity is picked, also when it has passed', () => {
    expect(quoteValidUntil({ saved: '2026-12-01', validityChanged: false, validityDays: 30, today })).toBe('2026-12-01');
    expect(quoteValidUntil({ saved: '2027-01-03', validityChanged: false, validityDays: 30, today })).toBe('2027-01-03');
  });
  it('a validity picked, or no saved date: today + its days', () => {
    expect(quoteValidUntil({ saved: '2026-12-01', validityChanged: true, validityDays: 60, today })).toBe('2027-02-18');
    expect(quoteValidUntil({ saved: '', validityChanged: false, validityDays: 30, today })).toBe('2027-01-19');
    expect(quoteValidUntil({ saved: null, validityChanged: false, validityDays: 7, today })).toBe('2026-12-27');
  });
});
