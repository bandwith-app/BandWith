import { describe, expect, it } from 'vitest';
import { fromDisplayLength, stageUnitsFor, stageSizeIn, toDisplayLength, unitsFromLocale, withStageUnits } from '../stageUnits';
import { standardTerms, contentInLanguage } from '../services/contracts';

describe('stageUnits', () => {
  it('a US band gets feet, everyone else meters', () => {
    expect(stageUnitsFor({ pricing_currency: 'USD' })).toBe('imperial');
    expect(stageUnitsFor({ pricing_currency: 'EUR' })).toBe('metric');
    expect(stageUnitsFor({ pricing_currency: 'GBP' })).toBe('metric');
    expect(stageUnitsFor({})).toBe('metric');
    expect(stageUnitsFor(null)).toBe('metric');
    // The country the band invoices from wins over the currency.
    expect(stageUnitsFor({ pricing_currency: 'EUR', country: 'US' })).toBe('imperial');
    expect(stageUnitsFor({ pricing_currency: 'USD', country: 'IT' })).toBe('metric');
  });

  it('the band can choose, and that wins', () => {
    expect(stageUnitsFor({ pricing_currency: 'USD', settings: { stage_units: 'metric' } })).toBe('metric');
    expect(stageUnitsFor({ pricing_currency: 'EUR', settings: { stage_units: 'imperial' } })).toBe('imperial');
    expect(stageUnitsFor({ pricing_currency: 'USD', settings: { stage_units: 'junk' } })).toBe('imperial');
    expect(stageUnitsFor({ pricing_currency: 'USD', settings: 'nope' as any })).toBe('imperial');
  });

  it('writes the chosen units into the band settings without losing other keys', () => {
    expect(withStageUnits({ a: 1 }, 'imperial')).toEqual({ a: 1, stage_units: 'imperial' });
    expect(withStageUnits(null, 'metric')).toEqual({ stage_units: 'metric' });
    expect(withStageUnits({ a: 1, stage_units: 'metric' }, null)).toEqual({ a: 1 });
  });

  it('shows feet as whole numbers and keeps them through a save (meters stored to 0.1)', () => {
    expect(toDisplayLength(6, 'metric')).toBe('6');
    expect(toDisplayLength(4.5, 'metric')).toBe('4.5');
    expect(toDisplayLength(6, 'imperial')).toBe('20');
    for (const ft of [8, 12, 16, 20, 24, 25, 32, 40, 99]) {
      const stored = Math.round((fromDisplayLength(String(ft), 'imperial') ?? 0) * 10) / 10;
      expect(toDisplayLength(stored, 'imperial')).toBe(String(ft));
    }
    expect(fromDisplayLength('6,5', 'metric')).toBe(6.5);
    expect(fromDisplayLength('', 'imperial')).toBeNull();
    expect(fromDisplayLength('-3', 'imperial')).toBeNull();
    // Nothing above 100 m (the database limit).
    expect(fromDisplayLength('400', 'imperial')).toBe(100);
  });

  it('formats the stage size in the band units', () => {
    const plot = { id: 'p', name: 'Full band', widthM: 7.3, depthM: 4.9, items: [] };
    expect(stageSizeIn(plot, 'imperial')).toBe('24 × 16 ft');
    expect(stageSizeIn({ ...plot, widthM: 6, depthM: 4 }, 'metric')).toBe('6 × 4 m');
    expect(stageSizeIn({ ...plot, widthM: null }, 'imperial')).toBe('');
  });

  it('the venue page follows the reader: US English reads feet', () => {
    expect(unitsFromLocale(['en-US'])).toBe('imperial');
    expect(unitsFromLocale(['en-GB', 'en-US'])).toBe('metric');
    expect(unitsFromLocale(['it-IT'])).toBe('metric');
    expect(unitsFromLocale(['en'])).toBe('metric');
    expect(unitsFromLocale([])).toBe('metric');
  });
});

describe('standard rider in the band units', () => {
  it('a US band asks for feet and 20 A circuits', () => {
    const us = standardTerms('rider', 'en', 'imperial');
    expect(us).toContain('20 × 12 ft');
    expect(us).toContain('20 A');
    expect(us).not.toContain('16 A');
    const eu = standardTerms('rider', 'en', 'metric');
    expect(eu).toContain('6 × 4 m');
    expect(eu).toContain('16 A');
    // The default stays metric (older callers).
    expect(standardTerms('rider', 'en')).toBe(eu);
  });

  it('every language has both versions', () => {
    for (const lang of ['it', 'es', 'fr', 'de', 'pt'] as const) {
      const us = standardTerms('rider', lang, 'imperial');
      expect(us).toMatch(/20[ -]A/);
      expect(us).toContain('20 × 12 ft');
      expect(us).not.toBe(standardTerms('rider', 'en', 'imperial'));
    }
  });

  it('untouched US standard text is re-written in the PDF language', () => {
    const us = standardTerms('rider', 'en', 'imperial');
    expect(contentInLanguage(us, 'rider', 'it')).toBe(standardTerms('rider', 'it', 'imperial'));
  });
});

// Dec 28: one rule for every member and the venue (362). The server's answer travels on the band.
describe('the band’s units as the server says them (362)', () => {
  it('an American band in EUR with no country reads feet, a New Zealand band in USD meters', () => {
    expect(stageUnitsFor({ pricing_currency: 'EUR', stage_units_auto: 'imperial' })).toBe('imperial');
    expect(stageUnitsFor({ pricing_currency: 'USD', stage_units_auto: 'metric' })).toBe('metric');
  });
  it('the admin’s choice still wins, then the country an admin is editing', () => {
    expect(stageUnitsFor({ settings: { stage_units: 'metric' }, stage_units_auto: 'imperial' })).toBe('metric');
    expect(stageUnitsFor({ country: 'US', pricing_currency: 'EUR', stage_units_auto: 'metric' })).toBe('imperial');
  });
  it('US territories read feet', () => {
    for (const country of ['PR', 'VI', 'GU', 'MP', 'AS']) expect(stageUnitsFor({ country, pricing_currency: 'EUR' })).toBe('imperial');
  });
  it('a member and an admin of one band agree', () => {
    const member = { pricing_currency: 'EUR', stage_units_auto: 'imperial' as const };
    expect(stageUnitsFor(member)).toBe(stageUnitsFor({ ...member, country: 'US' }));
  });
});
