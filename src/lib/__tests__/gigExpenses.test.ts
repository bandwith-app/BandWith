import { describe, expect, it } from 'vitest';
import {
  GIG_EXPENSE_CATEGORIES,
  distanceUnitFor,
  irsMileageRate,
  mileageAmount,
  gigBandFund,
  expenseRow,
} from '../gigExpenses';

describe('gig expenses (plan F2)', () => {
  it('US bands drive miles, everyone else kilometers', () => {
    expect(distanceUnitFor({ pricing_currency: 'USD' })).toBe('mi');
    expect(distanceUnitFor({ pricing_currency: 'EUR' })).toBe('km');
    expect(distanceUnitFor({ pricing_currency: 'USD', country: 'IT' })).toBe('km');
    expect(distanceUnitFor({ pricing_currency: 'EUR', country: 'US' })).toBe('mi');
    expect(distanceUnitFor(null)).toBe('km');
  });

  it('miles for a band that reads feet, kilometers for one that reads meters (362)', () => {
    expect(distanceUnitFor({ pricing_currency: 'EUR', stage_units_auto: 'imperial' })).toBe('mi');
    expect(distanceUnitFor({ pricing_currency: 'USD', stage_units_auto: 'metric' })).toBe('km');
    expect(distanceUnitFor({ pricing_currency: 'USD', settings: { stage_units: 'metric' }, country: 'US' })).toBe('km');
    // An admin's band carries its country in the price list.
    expect(distanceUnitFor({ pricing_currency: 'EUR', pricing_settings: { country: 'US' } })).toBe('mi');
    expect(distanceUnitFor({ pricing_currency: 'GBP', pricing_settings: { country: 'GB' } })).toBe('km');
  });

  it('the IRS business rate as of the expense date (irs.gov: 70¢ 2025, 72.5¢ to Jun 30 2026, 76¢ from Jul 1 2026)', () => {
    expect(irsMileageRate('2025-11-20')).toBe(0.7);
    expect(irsMileageRate('2026-01-01')).toBe(0.725);
    expect(irsMileageRate('2026-06-30')).toBe(0.725);
    expect(irsMileageRate('2026-07-01')).toBe(0.76);
    expect(irsMileageRate('2026-12-31')).toBe(0.76);
    // A later year keeps the last known rate until the table is updated.
    expect(irsMileageRate('2027-03-01')).toBe(0.76);
    // Before the table, or no date: nothing to prefill.
    expect(irsMileageRate('2019-05-01')).toBeNull();
    expect(irsMileageRate('')).toBeNull();
  });

  it('mileage is distance × rate, to the cent', () => {
    expect(mileageAmount(120, 0.725)).toBe(87);
    expect(mileageAmount(87.5, 0.76)).toBe(66.5);
    expect(mileageAmount(0, 0.76)).toBe(0);
  });

  it('the band fund is the fee less the musicians and the expenses, and can go below zero', () => {
    expect(gigBandFund(3600, 1300, [{ amount: 87 }, { amount: 180 }])).toBe(2033);
    expect(gigBandFund(1000, 900, [{ amount: 300 }])).toBe(-200);
    expect(gigBandFund(1000, 400, [])).toBe(600);
  });

  it('a row to save: mileage keeps distance, unit and rate; others none', () => {
    expect(expenseRow({ bandId: 'b', eventId: 'e', date: '2026-07-04', category: 'TRAVEL', title: 'Mileage', distance: 120, unit: 'mi', rate: 0.76 })).toEqual({
      band_id: 'b', event_id: 'e', date: '2026-07-04', type: 'expense', category: 'TRAVEL', title: 'Mileage',
      amount: 91.2, distance: 120, distance_unit: 'mi', distance_rate: 0.76, description: '120 mi × 0.76',
    });
    expect(expenseRow({ bandId: 'b', eventId: 'e', date: '2026-07-04', category: 'RENTAL', title: 'Van', amount: 180 })).toEqual({
      band_id: 'b', event_id: 'e', date: '2026-07-04', type: 'expense', category: 'RENTAL', title: 'Van', amount: 180,
    });
    expect(GIG_EXPENSE_CATEGORIES).toContain('COMMISSION');
  });
});

describe('money with cents where it matters', () => {
  it('whole dollars stay whole, mileage keeps its cents', async () => {
    const { moneyWithCents } = await import('../gigExpenses');
    expect(moneyWithCents(1900, '$', 'en-US')).toBe('$1,900');
    expect(moneyWithCents(91.2, '$', 'en-US')).toBe('$91.20');
    expect(moneyWithCents(1808.8, '$', 'en-US')).toBe('$1,808.80');
    expect(moneyWithCents(12808.8, '€', 'it-IT')).toBe('€12.808,80');
  });
});
