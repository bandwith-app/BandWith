import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  setActiveCurrency,
  getActiveSymbol,
  money,
  moneyShort,
  currencySymbol,
  deviceCurrency,
  placeCurrency,
  getActiveCurrency,
  findCountryPreset,
  countryName,
} from '@/lib/currency';
import { setLocalePref } from '@/lib/i18n';

describe('currency', () => {
  beforeEach(() => setActiveCurrency('EUR', 'band-a', true));

  it('maps codes to symbols and falls back to euro without a code', () => {
    expect(currencySymbol('USD')).toBe('$');
    expect(currencySymbol('GBP')).toBe('£');
    expect(currencySymbol('CHF')).toBe('CHF ');
    // Round 4: another code shows itself, never another currency's sign.
    expect(currencySymbol('XYZ')).toBe('XYZ ');
    expect(currencySymbol(undefined)).toBe('€');
  });

  it('formats with the active band currency', () => {
    expect(money(1250)).toBe('€1,250');
    setActiveCurrency('USD', 'band-a');
    expect(money(1250.5, 'auto')).toBe('$1,250.50');
    expect(moneyShort(1500)).toBe('$1.5k');
    expect(moneyShort(2000)).toBe('$2k');
    expect(money(-40)).toBe('-$40');
  });

  it('ignores currency updates from a band that is not active', () => {
    setActiveCurrency('GBP', 'band-b');
    expect(getActiveSymbol()).toBe('€');
    setActiveCurrency('GBP', 'band-b', true);
    expect(getActiveSymbol()).toBe('£');
  });

  it('country presets carry currency and standard VAT', () => {
    expect(findCountryPreset('IT')).toMatchObject({ currency: 'EUR', vatRate: 22 });
    expect(findCountryPreset('GB')).toMatchObject({ currency: 'GBP', vatRate: 20 });
    expect(findCountryPreset('US')).toMatchObject({ currency: 'USD', vatRate: 0 });
    expect(findCountryPreset('ZZ')).toBeUndefined();
  });
});

// Dec 22: every new band started in euros. Its currency is the one of where the device is.
describe('placeCurrency: the currency of where the device is', () => {
  it.each([
    ['America/New_York', 'USD'],
    ['America/Los_Angeles', 'USD'],
    ['Europe/London', 'GBP'],
    ['Europe/Zurich', 'CHF'],
    ['Europe/Rome', 'EUR'],
    ['Europe/Busingen', 'EUR'],
    ['Atlantic/Canary', 'EUR'],
    ['America/Martinique', 'EUR'],
    // Money the app doesn't have: US dollars.
    ['Pacific/Auckland', 'USD'],
    ['America/Sao_Paulo', 'USD'],
    ['Europe/Stockholm', 'USD'],
  ])('%s: %s', (zone, code) => expect(placeCurrency(zone, ['en-US'])).toBe(code));

  it('the place wins over the phone’s language', () => {
    expect(placeCurrency('America/New_York', ['it-IT'])).toBe('USD');
    expect(placeCurrency('Europe/Rome', ['en-US'])).toBe('EUR');
  });

  it('a clock that names no place: the device’s region, then US dollars', () => {
    for (const zone of [null, '', 'UTC', 'Etc/GMT+5', 'GMT']) {
      expect(placeCurrency(zone, ['en-GB'])).toBe('GBP');
      expect(placeCurrency(zone, [])).toBe('USD');
    }
  });
});

describe('countryName', () => {
  it('names the tax country in the app language', () => {
    setLocalePref('en');
    expect(countryName(findCountryPreset('DE')!)).toBe('Germany');
    setLocalePref('it');
    expect(countryName(findCountryPreset('DE')!)).toBe('Germania');
    setLocalePref('fr');
    expect(countryName(findCountryPreset('US')!)).toBe('États-Unis');
    setLocalePref('en');
  });
});

// Review r4 of #293 (QuoteCreationWizard): a quote in a currency outside the
// four the band can pick showed €. Every ISO code gets its own symbol.
describe('currencySymbol: any currency a quote can carry', () => {
  it('CAD, AUD and SEK are not €', async () => {
    const { currencySymbol } = await import('../currency');
    expect(currencySymbol('CAD')).toBe('CA$');
    expect(currencySymbol('AUD')).toBe('A$');
    expect(currencySymbol('SEK')).toBe('SEK ');
    expect(currencySymbol('usd')).toBe('$');
  });
  it('the four the band picks, and no currency: as before', async () => {
    const { currencySymbol } = await import('../currency');
    expect([currencySymbol('EUR'), currencySymbol('USD'), currencySymbol('GBP'), currencySymbol('CHF')]).toEqual(['€', '$', '£', 'CHF ']);
    expect(currencySymbol(null)).toBe('€');
    expect(currencySymbol('nope')).toBe('€');
  });
  it('the quote wizard uses it', async () => {
    const src = (await import('@/app/components/quotes/QuoteCreationWizard.tsx?raw')).default as string;
    expect(src).toMatch(/const currencySymbol = useMemo\(\(\) => symbolOf\(quoteCurrency\), \[quoteCurrency\]\);/);
  });

  // Hub 29 Nov: the solo demo account showed €0 on Home. With no band there
  // is no band currency: use the device's region (US-first when unknown).
  it('with no band, money follows the device region, US dollars when it is unknown', () => {
    expect(deviceCurrency(['en-US'])).toBe('USD');
    expect(deviceCurrency(['it-IT'])).toBe('EUR');
    expect(deviceCurrency(['de-AT', 'en'])).toBe('EUR');
    expect(deviceCurrency(['en-GB'])).toBe('GBP');
    expect(deviceCurrency(['de-CH'])).toBe('CHF');
    expect(deviceCurrency(['en'])).toBe('USD');
    expect(deviceCurrency(['ja-JP'])).toBe('USD');
    expect(deviceCurrency([])).toBe('USD');

    const langs = Object.getOwnPropertyDescriptor(Navigator.prototype, 'languages');
    Object.defineProperty(navigator, 'languages', { value: ['en-US'], configurable: true });
    try {
      setActiveCurrency(undefined, null, true);
      expect(getActiveCurrency()).toBe('USD');
      expect(money(0)).toBe('$0');
      // A band without a saved currency keeps the old default until its pricing loads.
      setActiveCurrency(undefined, 'band-a', true);
      expect(getActiveCurrency()).toBe('EUR');
    } finally {
      delete (navigator as unknown as Record<string, unknown>).languages;
      if (langs) Object.defineProperty(Navigator.prototype, 'languages', langs);
    }
  });
});

// Dec 22, before 1.0.37: with the place in its stead, a New Yorker's $150 read €150 while in Rome.
describe('no band: the currency stays the phone\'s, wherever it travels', () => {
  const phone = (language: string, timeZone: string) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue([language]);
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...real.call(this), timeZone };
    });
  };
  beforeEach(() => setActiveCurrency('GBP', 'band-a', true));
  afterEach(() => vi.restoreAllMocks());

  it('a US phone in Rome: dollars', () => {
    phone('en-US', 'Europe/Rome');
    setActiveCurrency(undefined, null, true);
    expect(money(150)).toBe('$150');
  });
  it('an Italian phone in New York: euros', () => {
    phone('it-IT', 'America/New_York');
    setActiveCurrency(undefined, null, true);
    expect(getActiveCurrency()).toBe('EUR');
  });
  it('a new band still starts with the currency of the place', () => {
    phone('en-US', 'Europe/Rome');
    expect(placeCurrency()).toBe('EUR');
    vi.restoreAllMocks();
    phone('it-IT', 'America/New_York');
    expect(placeCurrency()).toBe('USD');
  });
});
