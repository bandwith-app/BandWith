import { describe, it, expect } from 'vitest';
import { quoteTaxLabel, quoteTaxCountry, neutralTaxText, quoteTaxNeutralLabel, NEUTRAL_TAX_KEYS } from '../quoteTax';
import { translate } from '../i18n';
import wizardSource from '../../app/components/quotes/QuoteCreationWizard.tsx?raw';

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
    expect(quoteTaxLabel('en', { vatRate: 0, vatExempt: true, currency: 'usd' }, null)).toBe('Sales tax (exempt)');
    expect(quoteTaxLabel('en', { vatRate: 21, currency: 'USD' }, 'ES')).toBe('VAT 21%');
    expect(quoteTaxLabel('en', { vatRate: 0, currency: 'EUR' })).toBe('');
  });

  // Hub, Dec 22: "(exempt)" on every quote at 0% promised the client that no tax is due.
  it('a US band: exempt only when it said so, no line at 0% otherwise', () => {
    expect(quoteTaxLabel('en', { vatRate: 0 }, 'US')).toBe('');
    expect(quoteTaxLabel('en', { vatRate: 0, vatExempt: true }, 'US')).toBe('Sales tax (exempt)');
    expect(quoteTaxLabel('en', { vatRate: 8.875 }, 'us')).toBe('Sales tax 8.875%');
  });
});


// 12-14 (Codex): before the band's country is known the quote screens use neutral
// words, never a guessed VAT; each must exist in every language.
describe('neutral tax words (band country not known yet)', () => {
  it('every VAT string the wizard passes to tax() has a neutral form without VAT', () => {
    const vatKeys = [...wizardSource.matchAll(/\btax\(\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]);
    expect(vatKeys.length).toBeGreaterThan(5);
    for (const k of vatKeys) {
      expect(Object.keys(NEUTRAL_TAX_KEYS), k).toContain(k);
      expect(neutralTaxText(k)).not.toMatch(/VAT|sales/i);
    }
  });

  it('every neutral form is translated in every language', () => {
    for (const lang of ['it', 'es', 'de', 'fr', 'pt'] as const) {
      for (const neutral of [...Object.values(NEUTRAL_TAX_KEYS), 'Tax {rate}%']) {
        expect(translate(lang, neutral), `${lang}: ${neutral}`).not.toBe(neutral);
      }
    }
  });

  it('the preview line: Tax 8.875%, Tax exempt, or none', () => {
    expect(quoteTaxNeutralLabel('en', { vatRate: 8.875 })).toBe('Tax 8.875%');
    expect(quoteTaxNeutralLabel('en', { vatRate: 8.875, vatExempt: true })).toBe('Tax exempt');
    expect(quoteTaxNeutralLabel('en', { vatRate: 0 })).toBe('');
    expect(quoteTaxNeutralLabel('it', { vatRate: 22 })).toBe('Imposta 22%');
  });
});
