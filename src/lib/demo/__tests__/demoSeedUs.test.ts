import { describe, it, expect } from 'vitest';
import { buildSeed } from '../seed';
import quoteDemoSource from '../../../quote/demo.ts?raw';

/**
 * Plan live v2 A3 (rule of 21 Nov): the demo is a New York area band, in
 * English, in dollars and miles. It feeds the e2e suite, the Academy
 * captures and the store screenshots, so nothing Italian may be left in it.
 */
const ITALIAN = /\bEUR\b|€|Milano|Torino|Bollate|Cernobbio|Lake Como|Italy|\bVia [A-Z0-9]|\+39|Europe\/Rome|\bIT\d\d[A-Z]|Banca|\bAPS\b|Terrazza|Villa (Necchi|Erba|Arconati)|Cascina|Palazzo|Superstudio|Sempione|Lirico/;

describe('demo data: New York area, English, dollars', () => {
  const seed = buildSeed();
  // Block 7 (cases 180, 186): the band's one date abroad is saved in euros on purpose, to show
  // that money in another currency is never added to the dollar totals. Everything else is US.
  const abroad = seed.events.filter((e) => e.title === 'Festival Lyon');
  const text = JSON.stringify({ ...seed, events: seed.events.filter((e) => !abroad.includes(e)) });

  it('one date abroad, in euros, in France (never Italy)', () => {
    expect(abroad).toHaveLength(1);
    expect(abroad[0]).toMatchObject({ currency: 'EUR', venue_city: 'Lyon', venue_country: 'France' });
  });

  it('has no Italian place, currency, phone, bank or time zone left', () => {
    expect(text.match(ITALIAN)?.[0] ?? null).toBeNull();
  });

  it('money is in dollars, the band and its leader are in the New York area', () => {
    const currencies = new Set(
      Object.values(seed)
        .flat()
        .filter((r) => !abroad.includes(r))
        .flatMap((r) => ['currency', 'pricing_currency', 'deposit_paid_currency'].map((k) => r[k]).filter(Boolean)),
    );
    expect([...currencies]).toEqual(['USD']);
    expect(seed.quotes.every((q) => q.vat_amount === 0 && q.vat_exempt)).toBe(true);
    const band = seed.bands[0];
    expect(band.location).toMatch(/Brooklyn, NY/);
    expect(band.pricing_settings.bank_region).toBe('us');
    // The admin's money labels and new quotes read pricing_settings, not pricing_currency.
    expect(band.pricing_settings.currency).toBe('USD');
    expect(band.pricing_settings.default_vat_rate).toBe(0);
    const me = seed.profiles[0];
    expect(me.timezone).toBe('America/New_York');
    expect(me.phone).toMatch(/^\+1 /);
  });

  it('clients are people and companies, not placeholders ("Client A")', () => {
    expect(text.match(/\bClient [A-Z]\b|client\.[a-z]@/)?.[0] ?? null).toBeNull();
  });

  it('the wedding is the one the product site shows (bandwith.fun, site/src/ui/demos)', () => {
    const gig = seed.events.find((e) => e.event_type === 'gig' && /Wedding/.test(e.title));
    expect(gig).toMatchObject({ title: 'Hudson Valley Wedding', client_name: 'Emma Parker', venue_name: 'Glenwood Manor', venue_address: '14 Orchard Rd', venue_city: 'Rhinebeck' });
    expect(gig).toMatchObject({ load_in_time: '15:00', soundcheck_time: '16:30', start_time: '20:30' });
  });

  it('client quote links open in English', () => {
    for (const l of seed.quote_links ?? []) expect(l.lang).toBe('en');
  });

  it('the quote page demo (/quote.html?demo) is in dollars, in the New York area', () => {
    const q = quoteDemoSource.replace(/^\s*\/\/.*$/gm, '').replace(/l=it/g, '');
    expect(q.match(ITALIAN)?.[0] ?? null).toBeNull();
  });
});
