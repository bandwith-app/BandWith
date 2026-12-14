import { describe, it, expect } from 'vitest';
import { quoteTaxLabel, quoteTaxCountry } from '../quoteTax';

// 12-14: the app's own screens had no country to ask with; a dollar quote of
// a band that never picked a country is a US one.
describe('quoteTaxCountry', () => {
  it("the band's country wins, else dollars mean the US", () => {
    expect(quoteTaxCountry('it', 'USD')).toBe('IT');
    expect(quoteTaxCountry(null, 'USD')).toBe('US');
    expect(quoteTaxCountry(undefined, 'usd')).toBe('US');
    expect(quoteTaxCountry(null, 'EUR')).toBeNull();
    expect(quoteTaxCountry(null, null)).toBeNull();
  });
});

// The tax line of a client quote: a line only when it says something.
// "VAT 0%" on a quote with no tax is noise (a New York band saw it in the
// quote preview, 12-07).
describe('quoteTaxLabel', () => {
  it('no tax, no exemption, no reverse charge: no line', () => {
    expect(quoteTaxLabel('en', { vatRate: 0 }, 'IT')).toBe('');
    expect(quoteTaxLabel('en', { vatRate: 0 }, null)).toBe('');
    expect(quoteTaxLabel('en', {}, undefined)).toBe('');
  });

  it('a VAT rate keeps its line', () => {
    expect(quoteTaxLabel('en', { vatRate: 22 }, 'IT')).toBe('VAT 22%');
  });

  it('an exemption or a reverse charge is a statement the client must see', () => {
    expect(quoteTaxLabel('en', { vatExempt: true, vatRate: 0 }, 'IT')).toBe('VAT (Exempt)');
    expect(quoteTaxLabel('en', { reverseCharge: true, vatRate: 0 }, 'DE')).toBe('VAT (Reverse Charge 0%)');
  });

  it('a dollar quote with no country set reads as a US one on every surface (client page, PDF)', () => {
    expect(quoteTaxLabel('en', { vatRate: 8.875, currency: 'USD' })).toBe('Sales tax 8.875%');
    expect(quoteTaxLabel('en', { vatRate: 0, currency: 'usd' }, null)).toBe('Sales tax (exempt)');
    expect(quoteTaxLabel('en', { vatRate: 21, currency: 'USD' }, 'ES')).toBe('VAT 21%');
    expect(quoteTaxLabel('en', { vatRate: 0, currency: 'EUR' })).toBe('');
  });

  it('a US band keeps its sales tax wording', () => {
    expect(quoteTaxLabel('en', { vatRate: 0 }, 'US')).toBe('Sales tax (exempt)');
    expect(quoteTaxLabel('en', { vatRate: 8.875 }, 'us')).toBe('Sales tax 8.875%');
  });
});
