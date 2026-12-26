/**
 * Band currency + country tax presets.
 *
 * The active band's currency lives in its pricing settings (`pricing_settings.currency`).
 * This module keeps a tiny global store of it so every money label in the app
 * (dashboard cards, fees, finance, notifications) shows the band's currency
 * instead of a hard-coded "€".
 *
 * - `setActiveCurrency(code, bandId)` is called when the selected band's pricing loads or is saved.
 * - `money(v)` / `moneyShort(v)` format with the active symbol (safe outside React).
 * - `useCurrency()` subscribes a component so it re-renders when the currency changes.
 */
import { useSyncExternalStore } from 'react';

import { intlLocale, localDecimal } from '@/lib/i18n';
export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'CHF';

export const CURRENCIES: { code: CurrencyCode; symbol: string; label: string }[] = [
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'USD', symbol: '$', label: 'US dollar' },
  { code: 'GBP', symbol: '£', label: 'British pound' },
  { code: 'CHF', symbol: 'CHF ', label: 'Swiss franc' },
];

export interface CountryTaxPreset {
  code: string;
  name: string;
  currency: CurrencyCode;
  /** Standard VAT / sales-tax rate in percent. */
  vatRate: number;
  /** Short label for the tax ("VAT", "IVA", "MwSt", "Sales tax"…). */
  taxLabel: string;
  note?: string;
}

/** Standard rates; live-performance services can qualify for reduced rates, so the rate stays editable. */
export const COUNTRY_TAX_PRESETS: CountryTaxPreset[] = [
  { code: 'IT', name: 'Italy', currency: 'EUR', vatRate: 22, taxLabel: 'IVA' },
  { code: 'ES', name: 'Spain', currency: 'EUR', vatRate: 21, taxLabel: 'IVA' },
  { code: 'FR', name: 'France', currency: 'EUR', vatRate: 20, taxLabel: 'TVA' },
  { code: 'DE', name: 'Germany', currency: 'EUR', vatRate: 19, taxLabel: 'MwSt' },
  { code: 'PT', name: 'Portugal', currency: 'EUR', vatRate: 23, taxLabel: 'IVA' },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', vatRate: 21, taxLabel: 'BTW' },
  { code: 'BE', name: 'Belgium', currency: 'EUR', vatRate: 21, taxLabel: 'BTW/TVA' },
  { code: 'AT', name: 'Austria', currency: 'EUR', vatRate: 20, taxLabel: 'USt' },
  { code: 'IE', name: 'Ireland', currency: 'EUR', vatRate: 23, taxLabel: 'VAT' },
  { code: 'GR', name: 'Greece', currency: 'EUR', vatRate: 24, taxLabel: 'ΦΠΑ' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', vatRate: 20, taxLabel: 'VAT' },
  { code: 'CH', name: 'Switzerland', currency: 'CHF', vatRate: 8.1, taxLabel: 'MWST' },
  {
    code: 'US',
    name: 'United States',
    currency: 'USD',
    vatRate: 0,
    taxLabel: 'Sales tax',
    note: 'Sales tax depends on the state (and is often not charged on live performances). Set your local rate if it applies.',
  },
];

export const findCountryPreset = (code?: string | null): CountryTaxPreset | undefined =>
  code ? COUNTRY_TAX_PRESETS.find((c) => c.code === code) : undefined;

/** The country's name in the app's language ("Italia", "Allemagne"…); the English name where Intl can't name it. */
export const countryName = (c: Pick<CountryTaxPreset, 'code' | 'name'>): string => {
  try {
    // Intl.DisplayNames is ES2020+; the project's TS lib target is older.
    const DisplayNames = (Intl as unknown as { DisplayNames: new (l: string[], o: object) => { of: (code: string) => string | undefined } }).DisplayNames;
    return new DisplayNames([intlLocale()], { type: 'region' }).of(c.code) || c.name;
  } catch {
    return c.name;
  }
};

export const currencySymbol = (code?: string | null): string => {
  const known = CURRENCIES.find((c) => c.code === code)?.symbol;
  if (known) return known;
  // Any other ISO code a quote can carry (CAD, AUD, SEK...): its own symbol,
  // never €; a letters-only one gets a space, as "CHF ".
  const iso = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(iso)) return '€';
  try {
    const part = new Intl.NumberFormat('en-US', { style: 'currency', currency: iso })
      .formatToParts(0)
      .find((p) => p.type === 'currency')?.value;
    if (part) return /^[A-Za-z]+$/.test(part) ? `${part} ` : part;
  } catch {
    /* not a currency Intl knows */
  }
  return `${iso} `;
};

// ── Device currency (accounts with no band) ─────────────────────

/** Regions whose money is the euro (EU members using it, plus the euro-using microstates). */
const EURO_REGIONS = new Set([
  'AT', 'BE', 'BG', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
  'AD', 'MC', 'SM', 'VA', 'ME', 'XK',
]);

const regionOf = (tag: string): string | undefined => {
  try {
    // Intl.Locale is ES2020; the project's TS lib target is older.
    const L = (Intl as unknown as { Locale?: new (t: string) => { maximize(): { region?: string } } }).Locale;
    if (L) return new L(tag).maximize().region;
  } catch {
    /* not a valid tag */
  }
  return /^[a-z]{2,3}[-_]([A-Za-z]{2})\b/.exec(tag)?.[1]?.toUpperCase();
};

const deviceLanguages = (): readonly string[] => {
  try {
    return navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : [];
  } catch {
    return [];
  }
};

/** The device's own region (en-US → US). */
export const deviceRegion = (): string | null => regionOf(deviceLanguages()[0] ?? '') ?? null;

/**
 * The currency of the device's region, for an account with no band (no band
 * currency to show): en-US → USD, it-IT → EUR, en-GB → GBP, de-CH → CHF.
 * Unknown, or a region using another currency: US dollars (US-first).
 */
export const deviceCurrency = (languages: readonly string[] = deviceLanguages()): CurrencyCode => {
  for (const tag of languages) {
    const region = regionOf(tag);
    if (!region) continue;
    if (region === 'US') return 'USD';
    if (region === 'GB') return 'GBP';
    if (region === 'CH' || region === 'LI') return 'CHF';
    if (EURO_REGIONS.has(region)) return 'EUR';
    return 'USD';
  }
  return 'USD';
};

/** Time zones of the places that use the euro; Büsingen is Germany, the islands and overseas towns their country's. */
const EURO_ZONES = new Set([
  'Africa/Ceuta', 'America/Cayenne', 'America/Guadeloupe', 'America/Marigot', 'America/Martinique', 'America/Miquelon',
  'America/St_Barthelemy', 'Asia/Famagusta', 'Asia/Nicosia', 'Atlantic/Azores', 'Atlantic/Canary', 'Atlantic/Madeira',
  'Europe/Amsterdam', 'Europe/Andorra', 'Europe/Athens', 'Europe/Berlin', 'Europe/Bratislava', 'Europe/Brussels',
  'Europe/Busingen', 'Europe/Dublin', 'Europe/Helsinki', 'Europe/Lisbon', 'Europe/Ljubljana', 'Europe/Luxembourg',
  'Europe/Madrid', 'Europe/Malta', 'Europe/Mariehamn', 'Europe/Monaco', 'Europe/Nicosia', 'Europe/Paris', 'Europe/Podgorica',
  'Europe/Riga', 'Europe/Rome', 'Europe/San_Marino', 'Europe/Sofia', 'Europe/Tallinn', 'Europe/Vatican', 'Europe/Vienna',
  'Europe/Vilnius', 'Europe/Zagreb', 'Indian/Mayotte', 'Indian/Reunion',
]);
const POUND_ZONES = new Set(['Europe/London', 'Europe/Belfast', 'Europe/Guernsey', 'Europe/Isle_of_Man', 'Europe/Jersey']);
const FRANC_ZONES = new Set(['Europe/Zurich', 'Europe/Vaduz']);

export const deviceZone = (): string | null => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};

/**
 * The currency of where the device is: what a new band starts with (Dec 22:
 * every band started in euros). The time zone says the place, whatever language
 * the phone is in; a clock with no place in it (UTC) leaves it to the device's
 * region. A place with another currency than the app's four, or none: US dollars.
 */
export const placeCurrency = (zone: string | null = deviceZone(), languages: readonly string[] = deviceLanguages()): CurrencyCode => {
  if (!zone || !zone.includes('/') || zone.startsWith('Etc/')) return deviceCurrency(languages);
  if (EURO_ZONES.has(zone)) return 'EUR';
  if (POUND_ZONES.has(zone)) return 'GBP';
  if (FRANC_ZONES.has(zone)) return 'CHF';
  return 'USD';
};

/** The currency's name in the app's language ("US Dollar", "Dollaro statunitense"); the English one where Intl can't name it. */
export const currencyName = (code: CurrencyCode): string => {
  const fallback = CURRENCIES.find((c) => c.code === code)?.label ?? code;
  try {
    const DisplayNames = (Intl as unknown as { DisplayNames: new (l: string[], o: object) => { of: (code: string) => string | undefined } }).DisplayNames;
    return new DisplayNames([intlLocale()], { type: 'currency' }).of(code) || fallback;
  } catch {
    return fallback;
  }
};

// ── Active currency store ───────────────────────────────────────

let activeCode: CurrencyCode = 'EUR';
let activeBandId: string | null = null;
/** The band on screen. */
export const activeBand = (): string | null => activeBandId;
const listeners = new Set<() => void>();

const isCurrency = (code: unknown): code is CurrencyCode =>
  typeof code === 'string' && CURRENCIES.some((c) => c.code === code);

/** Set the active currency. When `bandId` is given and a different band is active, the call is ignored. */
export const setActiveCurrency = (code: string | null | undefined, bandId?: string | null, makeActive = false) => {
  if (makeActive) activeBandId = bandId ?? null;
  else if (bandId && activeBandId && bandId !== activeBandId) return;
  // No band selected: no band currency, so the phone's region decides. Not the place it is in
  // (`placeCurrency`): a fee already saved would change its sign on a trip.
  const next = isCurrency(code) ? code : makeActive && !bandId ? deviceCurrency() : 'EUR';
  if (next === activeCode) return;
  activeCode = next;
  listeners.forEach((l) => l());
};

export const getActiveCurrency = (): CurrencyCode => activeCode;
/** The currency of `bandId` when it is the band on screen; null for any other band (the server knows that one's: 261). */
export const bandCurrencyIfActive = (bandId: string | null | undefined): CurrencyCode | null =>
  bandId && activeBandId === bandId ? activeCode : null;
export const getActiveSymbol = (): string => currencySymbol(activeCode);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Re-renders the caller when the band currency changes; returns `{ code, symbol }`. */
export const useCurrency = () => {
  const code = useSyncExternalStore(subscribe, getActiveCurrency, getActiveCurrency);
  return { code, symbol: currencySymbol(code) };
};

// ── Formatters (read the active symbol at call time) ────────────

const sign = (v: number) => (v < 0 ? '-' : '');

/** "€1,250" (no decimals unless needed when `decimals` is 'auto'). `code`: the amount's own currency; none: the band's. */
export const money = (value: number | string | null | undefined, decimals: 0 | 2 | 'auto' = 0, code?: string | null): string => {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  const digits = decimals === 'auto' ? (Number.isInteger(abs) ? 0 : 2) : decimals;
  return `${sign(n)}${code ? currencySymbol(code) : getActiveSymbol()}${abs.toLocaleString(intlLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
};

/** "€1.5k" above 1000, otherwise "€950". */
export const moneyShort = (value: number | string | null | undefined, suffix: 'k' | 'K' = 'k'): string => {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign(n)}${getActiveSymbol()}${localDecimal(k.toFixed(abs % 1000 === 0 ? 0 : 1).replace(/\.0$/, ''))}${suffix}`;
  }
  return `${sign(n)}${getActiveSymbol()}${abs.toLocaleString(intlLocale())}`;
};
