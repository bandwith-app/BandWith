import { supabase } from '@/lib/supabase';
import { getBandPrivate } from './bandPrivate';
import { bandCurrencyIfActive, COUNTRY_TAX_PRESETS, setActiveCurrency, type CurrencyCode } from '@/lib/currency';
import { accountEpoch, onDeviceAccountChange } from '@/lib/deviceAccount';
import { translate, type Locale } from '@/lib/i18n';
import type { PerformanceType } from '@/app/data/quotes';
import { notifyBandPricingSaved } from './pricingEvents';
import { PICKED_MAX_BYTES } from '@/lib/pickedMax';


/**
 * Online deposits (Stripe / PayPal links on quotes and PDFs): not finished.
 * While this is off nothing of it shows, in the app or on the PDF.
 */
export const ONLINE_DEPOSITS_ENABLED = false;

export type PricingMode = 'per_musician' | 'flat_packages';
export type BandMarkupType = 'none' | 'percent' | 'fixed';
export type TravelCalcMode = 'per_vehicle' | 'per_musician' | 'flat_km';
export type LogisticsBillingMode = 'included' | 'separate' | 'client_provided';
export type ProductionBillingMode = 'included' | 'separate' | 'client_provided' | 'none';
export type CustomServiceCategory = 'performance' | 'production' | 'logistics' | 'custom';
export type CustomServiceUnit = 'flat' | 'per_person' | 'per_hour' | 'per_km';

export interface LineupPackagePreset {
  id: string;
  name: string;
  performanceType: PerformanceType;
  musiciansCount: number;
  flatPrice: number;
  description?: string;
  is_active: boolean;
}

export interface CustomService {
  id: string;
  name: string;
  category: CustomServiceCategory;
  description?: string;
  price: number;
  unit: CustomServiceUnit;
  default_duration_mins?: number;
  default_musicians?: number;
  is_active: boolean;
}

export interface BandPricingSettings {
  band_id: string;
  /**
   * False: the list was written for something else (the logo, the bank, the currency) and the
   * rates in it are the app's, which nobody set (Dec 22). Read it with `ratesNeverSet`.
   */
  rates_set?: boolean;
  currency: 'EUR' | 'USD' | 'GBP' | 'CHF' | string;
  /** ISO country code the band invoices from (drives the default currency + VAT preset). */
  country?: string;

  // ── 1. Universal Lineup & Base Pricing ────────────────────────
  pricing_mode: PricingMode;
  base_musician_rate: number;
  use_roster_member_fees: boolean;
  enable_external_sub_rate?: boolean;
  external_sub_rate?: number;
  lineup_packages: LineupPackagePreset[];

  // Legacy fields kept in sync for backward compatibility
  core_members_count: number;
  /** The band picked that size itself (2.0). Without it the app's own 4 is nobody's choice (usualLineupSize). */
  core_members_chosen?: boolean;
  core_member_rate: number;
  session_musician_rate: number;
  ceremony_musician_fee: number;
  cocktail_musician_fee: number;
  dj_hourly_rate: number;

  // ── 2. Band Fund / Agency Markup ──────────────────────────────
  band_markup_type: BandMarkupType;
  band_markup_value: number;
  margin_divisor: number; // Legacy sync: e.g. 0.85 for 15% margin

  // ── 3. Travel & Logistics ─────────────────────────────────────
  band_origin_address: string;
  band_origin_lat?: number;
  band_origin_lng?: number;
  travel_calc_mode: TravelCalcMode;
  travel_rate_per_km: number;
  travel_vehicles_count: number;
  free_travel_radius_km: number;
  default_travel_included: boolean;
  default_travel_mode: LogisticsBillingMode;

  // ── 4. Sound, Lighting & Production ───────────────────────────
  default_production_mode: ProductionBillingMode;
  default_production_tier: 'standard' | 'pro' | 'none';
  production_standard_fee: number;
  production_pro_fee: number;
  production_extra_location_fee: number;

  // ── 5. Unified Extra Sets & Add-On Services Catalog ───────────
  custom_services: CustomService[];

  // ── 6. Commercial Rules, Seasonality & Tax ────────────────────
  seasonal_pricing_enabled: boolean;
  peak_season_multiplier: number;
  low_season_multiplier: number;
  mid_season_multiplier?: number;
  rounding_step?: number;
  peak_months: number[];     // 1-12 (e.g. [5, 6, 9, 10])
  off_peak_months: number[]; // 1-12 (e.g. [1, 2, 3, 11])
  default_vat_rate: number;
  default_deposit_rate: number;
  default_validity_days: number;
  default_quote_disclaimer?: string;

  // ── 7. Branding, Sign-off & Bank Details (PDF) ────────────────
  band_logo_url?: string;
  /** #RRGGBB: the colour of the client's quote page, invoice and PDF (empty = BandWith ink + lime). */
  brand_color?: string;
  signature_url?: string;
  signer_name?: string;
  signer_role?: string;
  bank_account_holder?: string;
  /** Which bank format the band uses: EU (IBAN + BIC), US (account + ABA routing), other (account + SWIFT). */
  bank_region?: BankRegion;
  bank_iban?: string;
  /** Account number (US / other regions). */
  bank_account_number?: string;
  /** US ABA routing number (9 digits). */
  bank_routing_number?: string;
  bank_name?: string;
  bank_bic_swift?: string;
  default_payment_terms?: string;
  /** Online deposit links (Stripe payment link, PayPal.me). Inactive while ONLINE_DEPOSITS_ENABLED is false. */
  stripe_payment_link?: string;
  paypal_link?: string;
  contact_email?: string;
  contact_phone?: string;
  website?: string;
  legal_company_name?: string;
  tax_vat_id?: string;
  legal_address?: string;
}

export type BankRegion = 'eu' | 'us' | 'other';

/** The band's bank format; older settings with only an IBAN count as EU. */
export function bankRegionOf(s: Partial<BandPricingSettings>): BankRegion {
  if (s.bank_region === 'eu' || s.bank_region === 'us' || s.bank_region === 'other') return s.bank_region;
  if (s.bank_iban) return 'eu';
  if (s.currency === 'USD') return 'us';
  return 'eu';
}

/** The account identifier for the band's region (IBAN in the EU, account number elsewhere). */
export function bankAccountId(s: Partial<BandPricingSettings>): string {
  const region = bankRegionOf(s);
  return ((region === 'eu' ? s.bank_iban : s.bank_account_number) || '').trim();
}

/** True when there is enough to pay by bank transfer. */
export function hasBankAccount(s: Partial<BandPricingSettings>): boolean {
  return Boolean(bankAccountId(s));
}

/** "Label: value" lines for quote PDFs, in the band's bank format and the document language. */
export function bankDetailParts(s: Partial<BandPricingSettings>, lang: Locale = 'en'): string[] {
  const region = bankRegionOf(s);
  return [
    s.bank_account_holder ? translate(lang, 'Beneficiary: {name}', { name: s.bank_account_holder }) : '',
    bankAccountLine(s, lang),
    region === 'us' && s.bank_routing_number ? translate(lang, 'Routing (ABA): {number}', { number: s.bank_routing_number }) : '',
    s.bank_bic_swift ? `${region === 'eu' ? 'BIC' : 'SWIFT'}: ${s.bank_bic_swift}` : '',
    s.bank_name ? translate(lang, 'Bank: {name}', { name: s.bank_name }) : '',
  ].filter(Boolean);
}

/**
 * The bank details as label / value rows (the client's balance page shows
 * each with a Copy button), in the band's bank format and `lang`.
 */
export function bankDetailRows(s: Partial<BandPricingSettings>, lang: Locale = 'en'): { label: string; value: string }[] {
  const region = bankRegionOf(s);
  const account = bankAccountId(s);
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, value?: string | null) => {
    const v = (value ?? '').trim();
    if (v) rows.push({ label, value: v.slice(0, 120) });
  };
  add(translate(lang, 'Beneficiary'), s.bank_account_holder);
  add(region === 'eu' ? 'IBAN' : translate(lang, 'Account number'), account);
  if (region === 'us') add(translate(lang, 'Routing (ABA)'), s.bank_routing_number);
  add(region === 'eu' ? 'BIC' : 'SWIFT', s.bank_bic_swift);
  add(translate(lang, 'Bank'), s.bank_name);
  return rows;
}

/** The account line alone ("IBAN: …" / "Account: …"), '' when there is none. */
export function bankAccountLine(s: Partial<BandPricingSettings>, lang: Locale = 'en'): string {
  const account = bankAccountId(s);
  if (!account) return '';
  return bankRegionOf(s) === 'eu' ? `IBAN: ${account}` : translate(lang, 'Account: {number}', { number: account });
}

/** Masked account for compact UI ("IT60 X054 •••• 3456"). */
export function maskedBankAccount(s: Partial<BandPricingSettings>): string | null {
  const id = bankAccountId(s).replace(/\s+/g, '');
  if (!id) return null;
  if (bankRegionOf(s) === 'eu') return id.length > 8 ? `${id.slice(0, 4)} ${id.slice(4, 8)} •••• ${id.slice(-4)}` : id;
  return id.length > 4 ? `•••• ${id.slice(-4)}` : id;
}

export const DEFAULT_QUOTE_DISCLAIMER =
  'This quote is valid for {days} days from the issue date. Event date is officially reserved upon receipt of the booking deposit.';

// ── Default Lineup Formation Packages ───────────────────────────
export const DEFAULT_LINEUP_PACKAGES: LineupPackagePreset[] = [
  {
    id: 'pkg-solo',
    name: 'Solo',
    performanceType: 'solo',
    musiciansCount: 1,
    flatPrice: 350,
    description: 'Solo performance',
    is_active: true,
  },
  {
    id: 'pkg-duo',
    name: 'Duo',
    performanceType: 'duo',
    musiciansCount: 2,
    flatPrice: 650,
    description: 'Vocals + instrument duo',
    is_active: true,
  },
  {
    id: 'pkg-trio',
    name: 'Trio',
    performanceType: 'trio',
    musiciansCount: 3,
    flatPrice: 950,
    description: '3-piece compact lineup',
    is_active: true,
  },
  {
    id: 'pkg-full',
    name: 'Full Band',
    performanceType: 'full_band',
    musiciansCount: 5,
    flatPrice: 1600,
    description: 'Full live band show',
    is_active: true,
  },
];

// ── 1-Tap Genre / Band Type Service Preset Bundles ──────────────
export const WEDDING_SERVICE_PRESETS: CustomService[] = [
  {
    id: 'srv-ceremony',
    name: 'Ceremony Live Music',
    category: 'performance',
    description: 'Entrance, ceremony highlights & exit (30-45 mins)',
    price: 150,
    unit: 'per_person',
    default_duration_mins: 45,
    default_musicians: 2,
    is_active: true,
  },
  {
    id: 'srv-cocktail',
    name: 'Cocktail / Aperitif Set',
    category: 'performance',
    description: 'Welcome drinks acoustic/lounge set (60 mins)',
    price: 150,
    unit: 'per_person',
    default_duration_mins: 60,
    default_musicians: 3,
    is_active: true,
  },
  {
    id: 'srv-dinner',
    name: 'Dinner Background Set',
    category: 'performance',
    description: 'Soft background music during dinner',
    price: 400,
    unit: 'flat',
    default_duration_mins: 90,
    is_active: false,
  },
  {
    id: 'srv-afterparty-dj',
    name: 'After-Party DJ Set',
    category: 'performance',
    description: 'DJ music after the live band sets',
    price: 150,
    unit: 'per_hour',
    default_duration_mins: 120,
    is_active: true,
  },
  {
    id: 'srv-second-zone',
    name: 'Secondary Audio Zone',
    category: 'production',
    description: 'Extra speaker + wireless mic for outdoor/garden area',
    price: 180,
    unit: 'flat',
    is_active: true,
  },
];

export const CLUB_ROCK_SERVICE_PRESETS: CustomService[] = [
  {
    id: 'srv-extra-set',
    name: 'Extra 45m Live Set',
    category: 'performance',
    description: 'Additional 45-minute live performance set',
    price: 300,
    unit: 'flat',
    default_duration_mins: 45,
    is_active: true,
  },
  {
    id: 'srv-acoustic-opener',
    name: 'Acoustic Opening Set',
    category: 'performance',
    description: 'Warm-up acoustic set before main show',
    price: 250,
    unit: 'flat',
    default_duration_mins: 40,
    is_active: true,
  },
  {
    id: 'srv-sound-tech',
    name: 'Dedicated FOH Sound Engineer',
    category: 'production',
    description: 'Professional sound technician for the event',
    price: 250,
    unit: 'flat',
    is_active: true,
  },
  {
    id: 'srv-backline-share',
    name: 'Full Backline & Drum Kit Rental',
    category: 'production',
    description: 'Band provides full backline and drum kit',
    price: 200,
    unit: 'flat',
    is_active: true,
  },
];

export const CORPORATE_JAZZ_PRESETS: CustomService[] = [
  {
    id: 'srv-welcome-trio',
    name: 'Networking / Welcome Reception Set',
    category: 'performance',
    description: 'Elegant instrumental background set (60 mins)',
    price: 450,
    unit: 'flat',
    default_duration_mins: 60,
    is_active: true,
  },
  {
    id: 'srv-wireless-mics',
    name: 'Speech & Awards Wireless Mic Package',
    category: 'production',
    description: 'PA coverage + 2 wireless microphones for speeches',
    price: 150,
    unit: 'flat',
    is_active: true,
  },
  {
    id: 'srv-early-loadin',
    name: 'Early Load-In / Idle Waiting Time',
    category: 'logistics',
    description: 'Setup prior to corporate doors opening',
    price: 75,
    unit: 'per_hour',
    is_active: true,
  },
];

// Backward-compatible aliases
export const WEDDING_EVENT_PRESETS = WEDDING_SERVICE_PRESETS;
export const ORIGINAL_CLUB_PRESETS = CLUB_ROCK_SERVICE_PRESETS;
export const JAZZ_CORPORATE_PRESETS = CORPORATE_JAZZ_PRESETS;

export const DEFAULT_BAND_PRICING: BandPricingSettings = {
  band_id: 'default',
  currency: 'EUR',

  // Universal Lineup Pricing
  pricing_mode: 'per_musician',
  base_musician_rate: 250,
  use_roster_member_fees: true,
  enable_external_sub_rate: false,
  external_sub_rate: 200,
  lineup_packages: DEFAULT_LINEUP_PACKAGES,

  // Legacy fields synced
  core_members_count: 4,
  core_member_rate: 250,
  session_musician_rate: 200,
  ceremony_musician_fee: 150,
  cocktail_musician_fee: 150,
  dj_hourly_rate: 150,

  // Band Fund / Markup
  band_markup_type: 'none',
  band_markup_value: 0,
  margin_divisor: 1,

  // Travel & Logistics
  band_origin_address: '',
  travel_calc_mode: 'per_vehicle',
  travel_rate_per_km: 0.5,
  travel_vehicles_count: 1,
  free_travel_radius_km: 30,
  default_travel_included: false,
  default_travel_mode: 'separate',

  // Sound & Lighting
  default_production_mode: 'included',
  default_production_tier: 'standard',
  production_standard_fee: 300,
  production_pro_fee: 600,
  production_extra_location_fee: 180,

  // Unified Services Catalog
  custom_services: WEDDING_SERVICE_PRESETS,

  // Commercial Rules & Tax
  seasonal_pricing_enabled: false,
  peak_season_multiplier: 1.15,
  low_season_multiplier: 0.9,
  peak_months: [5, 6, 9, 10],
  off_peak_months: [1, 2, 3, 11],
  default_vat_rate: 21,
  default_deposit_rate: 30,
  default_validity_days: 30,
  default_quote_disclaimer: DEFAULT_QUOTE_DISCLAIMER,

  // Branding & Bank
  band_logo_url: '',
  brand_color: '',
  signature_url: '',
  signer_name: '',
  signer_role: '',
  bank_account_holder: '',
  bank_iban: '',
  bank_account_number: '',
  bank_routing_number: '',
  bank_name: '',
  bank_bic_swift: '',
  default_payment_terms: '30% deposit upon booking; 70% balance due on event date.',
};

/**
 * What "Reset to recommended defaults" puts back (12-20, case 131): the rates
 * and services only. Currency, country, tax, quote terms, home base, branding,
 * signature, bank and contact details are the band's own and stay as they are.
 */
export const RATE_AND_SERVICE_KEYS = [
  'pricing_mode', 'base_musician_rate', 'use_roster_member_fees', 'enable_external_sub_rate', 'external_sub_rate',
  'lineup_packages', 'core_members_count', 'core_member_rate', 'session_musician_rate', 'ceremony_musician_fee',
  'cocktail_musician_fee', 'dj_hourly_rate',
  'band_markup_type', 'band_markup_value', 'margin_divisor',
  'travel_calc_mode', 'travel_rate_per_km', 'travel_vehicles_count', 'free_travel_radius_km',
  'default_travel_included', 'default_travel_mode',
  'default_production_mode', 'default_production_tier', 'production_standard_fee', 'production_pro_fee',
  'production_extra_location_fee',
  'custom_services',
  'seasonal_pricing_enabled', 'peak_season_multiplier', 'low_season_multiplier', 'peak_months', 'off_peak_months',
] as const satisfies readonly (keyof BandPricingSettings)[];

/** The band's settings with only its rates and services back to the defaults. */
export function resetRatesAndServices(settings: BandPricingSettings): BandPricingSettings {
  const next: BandPricingSettings = { ...settings };
  for (const key of RATE_AND_SERVICE_KEYS) {
    const value = DEFAULT_BAND_PRICING[key];
    // Lists are copied: an edit after the reset never changes the defaults themselves.
    (next as unknown as Record<string, unknown>)[key] = Array.isArray(value) ? structuredClone(value) : value;
  }
  return next;
}

const normalizeServiceCategory = (cat?: string): CustomServiceCategory => {
  if (cat === 'performance' || cat === 'production' || cat === 'logistics' || cat === 'custom') {
    return cat;
  }
  return 'custom';
};

/**
 * Ensures any previously saved band settings in Supabase/LocalStorage
 * automatically gain the new universal fields without losing existing values.
 */
export function normalizeBandPricingSettings(
  raw?: Partial<BandPricingSettings> | null,
  bandId = 'default'
): BandPricingSettings {
  const merged: BandPricingSettings = {
    ...DEFAULT_BAND_PRICING,
    ...(raw || {}),
    band_id: raw?.band_id || bandId,
  };

  // Sync base_musician_rate <-> core_member_rate (fallback to core_member_rate || 250)
  if (raw?.base_musician_rate !== undefined && raw.core_member_rate === undefined) {
    merged.core_member_rate = raw.base_musician_rate;
  } else if (raw?.base_musician_rate === undefined) {
    merged.base_musician_rate = raw?.core_member_rate || 250;
    merged.core_member_rate = merged.base_musician_rate;
  }

  // Sync external_sub_rate <-> session_musician_rate
  if (raw?.external_sub_rate !== undefined && raw.session_musician_rate === undefined) {
    merged.session_musician_rate = raw.external_sub_rate;
  } else if (raw?.external_sub_rate === undefined && raw?.session_musician_rate !== undefined) {
    merged.external_sub_rate = raw.session_musician_rate;
  }

  // Migrate legacy margin_divisor (< 1) to transparent band_markup_type
  if (
    raw?.band_markup_type === undefined &&
    typeof raw?.margin_divisor === 'number' &&
    raw.margin_divisor > 0 &&
    raw.margin_divisor < 1
  ) {
    merged.band_markup_type = 'percent';
    merged.band_markup_value = Math.round((1 - raw.margin_divisor) * 100);
  }

  // Keep legacy margin_divisor synced with band_markup_type
  if (merged.band_markup_type === 'percent' && merged.band_markup_value > 0) {
    merged.margin_divisor = Math.max(0.1, Number((1 - merged.band_markup_value / 100).toFixed(2)));
  } else {
    merged.margin_divisor = 1;
  }

  // Sync default_travel_included <-> default_travel_mode
  if (raw?.default_travel_included !== undefined && raw?.default_travel_mode === undefined) {
    merged.default_travel_mode = raw.default_travel_included ? 'included' : 'separate';
  } else if (raw?.default_travel_mode !== undefined && raw?.default_travel_included === undefined) {
    merged.default_travel_included = raw.default_travel_mode === 'included';
  } else {
    merged.default_travel_included = Boolean(merged.default_travel_included);
    if (merged.default_travel_included && merged.default_travel_mode === 'separate') {
      merged.default_travel_mode = 'included';
    } else if (!merged.default_travel_included && merged.default_travel_mode === 'included') {
      merged.default_travel_mode = 'separate';
    }
  }

  // Normalize lineup packages
  if (!Array.isArray(merged.lineup_packages) || merged.lineup_packages.length === 0) {
    merged.lineup_packages = DEFAULT_LINEUP_PACKAGES.map(p => ({ ...p }));
  }

  // Normalize custom_services & migrate legacy wedding fees if upgrading from pre-universal schema
  if (!Array.isArray(merged.custom_services)) {
    merged.custom_services = WEDDING_SERVICE_PRESETS.map(s => ({ ...s }));
  } else {
    merged.custom_services = merged.custom_services.map(s => ({
      ...s,
      category: normalizeServiceCategory(s.category),
    }));

    if (raw && raw.pricing_mode === undefined) {
      const existingIds = new Set(merged.custom_services.map(s => s.id));
      const migratedWeddingSets: CustomService[] = [];

      if (!existingIds.has('srv-ceremony') && (raw.ceremony_musician_fee ?? 0) > 0) {
        migratedWeddingSets.push({
          ...WEDDING_SERVICE_PRESETS[0],
          price: raw.ceremony_musician_fee!,
        });
      }
      if (!existingIds.has('srv-cocktail') && (raw.cocktail_musician_fee ?? 0) > 0) {
        migratedWeddingSets.push({
          ...WEDDING_SERVICE_PRESETS[1],
          price: raw.cocktail_musician_fee!,
        });
      }
      if (!existingIds.has('srv-afterparty-dj') && (raw.dj_hourly_rate ?? 0) > 0) {
        migratedWeddingSets.push({
          ...WEDDING_SERVICE_PRESETS[3],
          price: raw.dj_hourly_rate!,
        });
      }

      if (migratedWeddingSets.length > 0) {
        merged.custom_services = [...migratedWeddingSets, ...merged.custom_services];
      }
    }
  }

  return merged;
}

// ── Universal Calculation Helpers ───────────────────────────────

export function calculateTravelFeeFromSettings(
  oneWayDistanceKm: number,
  musiciansCount: number,
  settings: BandPricingSettings
): number {
  if (!oneWayDistanceKm || oneWayDistanceKm <= 0) return 0;
  const freeRadius = Math.max(0, settings.free_travel_radius_km ?? 0);
  const billableKm = Math.max(0, oneWayDistanceKm - freeRadius);
  if (billableKm <= 0) return 0;

  const rate = settings.travel_rate_per_km ?? 0.5;
  const roundtripKm = billableKm * 2;

  switch (settings.travel_calc_mode) {
    case 'per_musician':
      return Math.round(roundtripKm * rate * Math.max(1, musiciansCount));
    case 'flat_km':
      return Math.round(roundtripKm * rate);
    case 'per_vehicle':
    default: {
      const vehicles = Math.max(1, settings.travel_vehicles_count || 1);
      return Math.round(roundtripKm * rate * vehicles);
    }
  }
}

export function calculateLineupBaseFromSettings(params: {
  packageId?: string;
  performanceType?: PerformanceType;
  musiciansCount: number;
  rosterFeesSum?: number;
  eventMonth?: number; // 1-12
  settings: BandPricingSettings;
}): {
  rawLineupCost: number;
  bandMarkupAmount: number;
  seasonalAdjustmentAmount: number;
  totalLineupBase: number;
} {
  const { packageId, performanceType, musiciansCount, rosterFeesSum, eventMonth, settings } = params;

  let rawLineupCost = 0;

  if (settings.pricing_mode === 'flat_packages') {
    const activePkgs = (settings.lineup_packages || []).filter(p => p.is_active);
    const matchedPkg =
      (packageId ? activePkgs.find(p => p.id === packageId) : undefined) ||
      (performanceType ? activePkgs.find(p => p.performanceType === performanceType) : undefined) ||
      activePkgs.find(p => p.musiciansCount === musiciansCount) ||
      activePkgs[activePkgs.length - 1];

    rawLineupCost = matchedPkg
      ? matchedPkg.flatPrice
      : Math.max(1, musiciansCount) * (settings.base_musician_rate || settings.core_member_rate || 250);
  } else {
    if (settings.use_roster_member_fees && rosterFeesSum && rosterFeesSum > 0) {
      rawLineupCost = rosterFeesSum;
    } else {
      const rate = settings.base_musician_rate || settings.core_member_rate || 250;
      rawLineupCost = Math.max(1, musiciansCount) * rate;
    }
  }

  // Band Fund / Agency Markup
  let bandMarkupAmount = 0;
  if (settings.band_markup_type === 'fixed' && settings.band_markup_value > 0) {
    bandMarkupAmount = Math.round(settings.band_markup_value);
  } else if (settings.band_markup_type === 'percent' && settings.band_markup_value > 0) {
    bandMarkupAmount = Math.round(rawLineupCost * (settings.band_markup_value / 100));
  }

  const subtotalBeforeSeason = rawLineupCost + bandMarkupAmount;

  // Optional Seasonal Adjustment
  let seasonalAdjustmentAmount = 0;
  if (settings.seasonal_pricing_enabled && eventMonth) {
    if (settings.peak_months?.includes(eventMonth)) {
      seasonalAdjustmentAmount = Math.round(
        subtotalBeforeSeason * ((settings.peak_season_multiplier || 1) - 1)
      );
    } else if (settings.off_peak_months?.includes(eventMonth)) {
      seasonalAdjustmentAmount = -Math.round(
        subtotalBeforeSeason * (1 - (settings.low_season_multiplier || 1))
      );
    }
  }

  return {
    rawLineupCost,
    bandMarkupAmount,
    seasonalAdjustmentAmount,
    totalLineupBase: Math.max(0, subtotalBeforeSeason + seasonalAdjustmentAmount),
  };
}

export interface SmartQuoteInput {
  musiciansCount: number;
  performanceType?: PerformanceType;
  distanceKm: number;
  productionTier: 'standard' | 'pro' | 'none';
  extraLocationsCount?: number;
  cocktailMusicians?: number;
  ceremonyMusicians?: number;
  djHours?: number;
  discountPercent?: number;
  eventMonth?: number;
}

export interface SmartQuoteBreakdown {
  coreMusiciansCost: number;
  bandMarkupCost: number;
  seasonalAdjustmentCost: number;
  totalLineupBase: number;
  productionCost: number;
  travelCost: number;
  extrasCost: number;
  netTotal: number;
  vatAmount: number;
  totalWithVat: number;
}

export function calculateSmartQuote(
  input: SmartQuoteInput,
  settings: BandPricingSettings
): SmartQuoteBreakdown {
  const lineup = calculateLineupBaseFromSettings({
    performanceType: input.performanceType,
    musiciansCount: input.musiciansCount,
    eventMonth: input.eventMonth,
    settings,
  });

  const isProductionFree =
    settings.default_production_mode === 'included' ||
    settings.default_production_mode === 'client_provided' ||
    settings.default_production_mode === 'none' ||
    input.productionTier === 'none';

  const productionCost = isProductionFree
    ? 0
    : input.productionTier === 'pro'
      ? settings.production_pro_fee
      : settings.production_standard_fee;

  const extraZonesCost =
    (input.extraLocationsCount || 0) * (settings.production_extra_location_fee || 0);

  const isTravelFree =
    Boolean(settings.default_travel_included) ||
    settings.default_travel_mode === 'included' ||
    settings.default_travel_mode === 'client_provided';

  const travelCost = isTravelFree
    ? 0
    : calculateTravelFeeFromSettings(input.distanceKm, input.musiciansCount, settings);

  const ceremonyCost = (input.ceremonyMusicians || 0) * (settings.ceremony_musician_fee || 0);
  const cocktailCost = (input.cocktailMusicians || 0) * (settings.cocktail_musician_fee || 0);
  const djCost = (input.djHours || 0) * (settings.dj_hourly_rate || 0);
  const extrasCost = ceremonyCost + cocktailCost + djCost + extraZonesCost;

  const grossBeforeDiscount = lineup.totalLineupBase + productionCost + travelCost + extrasCost;
  const discountAmt =
    input.discountPercent && input.discountPercent > 0
      ? Math.round(grossBeforeDiscount * (input.discountPercent / 100))
      : 0;

  const netTotal = Math.max(0, grossBeforeDiscount - discountAmt);
  const vatAmount = Math.round(netTotal * ((settings.default_vat_rate || 0) / 100));
  const totalWithVat = netTotal + vatAmount;

  return {
    coreMusiciansCost: lineup.rawLineupCost,
    bandMarkupCost: lineup.bandMarkupAmount,
    seasonalAdjustmentCost: lineup.seasonalAdjustmentAmount,
    totalLineupBase: lineup.totalLineupBase,
    productionCost,
    travelCost,
    extrasCost,
    netTotal,
    vatAmount,
    totalWithVat,
  };
}

// ── Persistence Layer (Supabase + LocalStorage Fallback) ────────

const STORAGE_KEY_PREFIX = 'bandwith_pricing_settings_';
/** Whose copies they are: rates and bank details, for the admin who read them. */
const STORAGE_OWNER_KEY = 'bandwith_pricing_owner';
/**
 * The copies go with the account: at sign-out, and when somebody else is in
 * (a bandmate who isn't an admin, with no signal, was given them). Older
 * versions kept them with no name on them: those go too, once.
 */
onDeviceAccountChange((next) => {
  try {
    if (!next || localStorage.getItem(STORAGE_OWNER_KEY) !== next) {
      Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
        .filter((k) => k.startsWith(STORAGE_KEY_PREFIX))
        .forEach((k) => localStorage.removeItem(k));
    }
    if (next) localStorage.setItem(STORAGE_OWNER_KEY, next);
    else localStorage.removeItem(STORAGE_OWNER_KEY);
  } catch {
    /* storage blocked: nothing kept anyway */
  }
});

/**
 * The band's country as its last pricing load left it (BandContext loads the
 * selected band's on start), without a round trip: quote screens label their
 * tax with it (quoteTax.ts). Null for members and before the first load.
 */
export function cachedBandCountry(bandId: string | null | undefined): string | null {
  const country = cachedBandPricing(bandId)?.country;
  return typeof country === 'string' && country ? country : null;
}

/** The band's price list as its last load left it, without a round trip. Null for members and before the first load. */
export function cachedBandPricing(bandId: string | null | undefined): Partial<BandPricingSettings> | null {
  if (!bandId) return null;
  try {
    const cached = localStorage.getItem(`${STORAGE_KEY_PREFIX}${bandId}`);
    return cached ? (JSON.parse(cached) as Partial<BandPricingSettings> | null) : null;
  } catch {
    return null;
  }
}

/** The answers getBandPricing gave as the app's defaults because the band's settings
 * couldn't be read (offline, nothing cached). Kept per answer, not per band, so two
 * loads in flight never mark each other (Codex on #593). */
const fallbackAnswers = new WeakSet<BandPricingSettings>();

/**
 * True when these settings are the app's defaults that getBandPricing answered in
 * place of the band's settings it couldn't read (offline with nothing cached). The
 * quote then offers no add-on and guesses no tax word from them (Codex, 12-14).
 */
export function isFallbackPricing(settings: BandPricingSettings): boolean {
  return fallbackAnswers.has(settings);
}

/** The answers getBandPricing gave from this device's copy because the band's settings
 * couldn't be read: they may be older than the band's (changed on another device). */
const cachedAnswers = new WeakSet<BandPricingSettings>();

/**
 * True when these settings are this device's copy, answered because the band's settings
 * couldn't be read. Fine to show and edit; never written back whole (review of 130, 12-20).
 */
export function isCachedPricing(settings: BandPricingSettings): boolean {
  return cachedAnswers.has(settings);
}

/** The answers getBandPricing gave for a band whose row was read with no price list saved yet. */
const neverSavedAnswers = new WeakSet<BandPricingSettings>();

/**
 * True on a first setup: the band's row was read and holds no price list yet. Only then may
 * the band's logo and home base be written into it (fillIfEmpty); in a saved price list an
 * empty one may have been cleared on purpose (review 5 of 130, 12-20).
 */
export function isNeverSavedPricing(settings: BandPricingSettings): boolean {
  return neverSavedAnswers.has(settings);
}

/** The answers with the app's rates because the reader is no admin of the band. */
const notAdminAnswers = new WeakSet<BandPricingSettings>();

/**
 * True when the rates in these settings are the band's own: a saved price list, read now
 * or from this device's copy. False for the app's starting rates, which nobody set: an
 * example to show, never a fee to save (Dec 22: a new band's gig was saved with $250).
 */
export function hasBandRates(settings: BandPricingSettings): boolean {
  return !ratesNeverSet(settings) && !fallbackAnswers.has(settings) && !notAdminAnswers.has(settings);
}

/**
 * How many play when nobody said otherwise. The price list starts at 4 and is saved whole, so a 4 the
 * band never picked is not a choice: everybody plays (a band of five was sold as a "4-piece band").
 */
export function usualLineupSize(settings: Pick<BandPricingSettings, 'core_members_count' | 'core_members_chosen'>, members: number): number {
  const size = settings.core_members_count;
  const picked = !!size && (settings.core_members_chosen === true || size !== DEFAULT_BAND_PRICING.core_members_count);
  return picked || members <= 0 ? size || members || DEFAULT_BAND_PRICING.core_members_count : members;
}

/** What a musician's fee comes from. */
const MUSICIAN_RATE_KEYS = ['base_musician_rate', 'core_member_rate', 'session_musician_rate', 'external_sub_rate', 'core_members_count'] as const;

/**
 * True when the band's settings were read and nobody ever set its rates: no price list, or one
 * written for something else. The mark counts only over the app's own rates: an app from
 * before it changes a rate and leaves the mark where it was.
 */
export function ratesNeverSet(settings: BandPricingSettings): boolean {
  return neverSavedAnswers.has(settings)
    || (settings.rates_set === false && MUSICIAN_RATE_KEYS.every((key) => settings[key] === DEFAULT_BAND_PRICING[key]));
}

/** A new band's settings: its currency and nothing else (services/bands createBand). Not a price list. */
const onlyCurrency = (settings: unknown): settings is { currency: string } =>
  !!settings && typeof settings === 'object' && Object.keys(settings).length === 1 && typeof (settings as { currency?: unknown }).currency === 'string';

/**
 * The tax a band starts with in this currency. Dollars, pounds and francs are one country's
 * here: its tax, as picking that country does. 21% is a euro country's: a new band's first
 * quote in New York had it (Dec 22).
 */
export const startingTax = (currency: string): number =>
  (currency === DEFAULT_BAND_PRICING.currency ? undefined : COUNTRY_TAX_PRESETS.find((c) => c.currency === currency)?.vatRate) ?? DEFAULT_BAND_PRICING.default_vat_rate;

/** The app's starting settings for a band, in its own currency where known. */
const startingPricing = (bandId: string, currency?: string): BandPricingSettings => {
  const code = currency ?? bandCurrencyIfActive(bandId) ?? DEFAULT_BAND_PRICING.currency;
  return normalizeBandPricingSettings({ ...DEFAULT_BAND_PRICING, currency: code, default_vat_rate: startingTax(code), band_id: bandId }, bandId);
};

/** What a form starts from until the band's settings are read: the app's, in the band's currency, and no band rates. */
export function unreadPricing(bandId: string | null | undefined): BandPricingSettings {
  const starting = startingPricing(bandId || 'default');
  fallbackAnswers.add(starting);
  return starting;
}

export async function getBandPricing(bandId: string): Promise<BandPricingSettings> {
  const effectiveId = bandId || 'default';
  const localKey = `${STORAGE_KEY_PREFIX}${effectiveId}`;
  // The band's row was read: with no settings in it, the defaults are the band's own.
  let readBand = effectiveId === 'default';
  // Asked for the account signed in now: once it has left, its answer is nobody's.
  const asked = accountEpoch();
  const left = () => {
    const none = normalizeBandPricingSettings(DEFAULT_BAND_PRICING, effectiveId);
    fallbackAnswers.add(none);
    return none;
  };

  try {
    if (effectiveId !== 'default') {
      // Admins only (077): members get no row and never see the band's
      // rates or bank details. Their currency comes from pricing_currency.
      const { data, error } = await getBandPrivate([effectiveId]);
      if (asked !== accountEpoch()) return left();
      if (!error) readBand = true;

      if (!error && data.length === 0) {
        // Not an admin of this band: drop any copy an older version cached.
        try { localStorage.removeItem(localKey); } catch { /* storage unavailable */ }
        const notMine = startingPricing(effectiveId);
        notAdminAnswers.add(notMine);
        return notMine;
      }

      const settings = data[0]?.private?.pricing_settings;
      if (!error && (!settings || onlyCurrency(settings))) {
        // No price list saved yet: a copy left on this device is from before (another band
        // state, or a list taken back) and must not be written back as the band's.
        const currency = onlyCurrency(settings) ? settings.currency : undefined;
        try {
          if (currency) localStorage.setItem(localKey, JSON.stringify({ currency }));
          else localStorage.removeItem(localKey);
        } catch { /* storage unavailable */ }
        const defaults = startingPricing(effectiveId, currency);
        if (currency) setActiveCurrency(currency, effectiveId);
        neverSavedAnswers.add(defaults);
        return defaults;
      }
      if (!error && settings) {
        const normalized = normalizeBandPricingSettings(settings as BandPricingSettings, effectiveId);
        // A full storage must not throw the band's settings away for the defaults.
        try { localStorage.setItem(localKey, JSON.stringify(normalized)); } catch { /* storage unavailable */ }
        setActiveCurrency(normalized.currency, effectiveId);
        return normalized;
      }
    }
  } catch (err) {
    console.warn('[pricing] Supabase fetch fallback to localStorage:', err);
  }
  if (asked !== accountEpoch()) return left();

  try {
    const cached = localStorage.getItem(localKey);
    const kept: unknown = cached ? JSON.parse(cached) : null;
    if (onlyCurrency(kept)) {
      // Its currency is known, its prices aren't: another device may have set them since.
      const starting = startingPricing(effectiveId, kept.currency);
      setActiveCurrency(starting.currency, effectiveId);
      fallbackAnswers.add(starting);
      return starting;
    }
    if (kept) {
      const normalized = normalizeBandPricingSettings(kept as Partial<BandPricingSettings>, effectiveId);
      setActiveCurrency(normalized.currency, effectiveId);
      if (!readBand) cachedAnswers.add(normalized);
      return normalized;
    }
  } catch {
    // Ignore JSON parse errors
  }

  const defaults = startingPricing(effectiveId);
  if (!readBand) fallbackAnswers.add(defaults);
  return defaults;
}

/**
 * Saves the band's pricing settings (rates, payment details used on quotes).
 * Throws when the database did not take them (offline, not an admin, no
 * row changed): the caller keeps the edit on screen to try again. Only a
 * save the database confirmed becomes the cached copy and the active
 * currency, so a failed edit can never pass for saved.
 */
export async function saveBandPricing(
  settings: BandPricingSettings
): Promise<BandPricingSettings> {
  const effectiveId = settings.band_id || 'default';
  const normalized = normalizeBandPricingSettings(settings, effectiveId);
  const localKey = `${STORAGE_KEY_PREFIX}${effectiveId}`;
  const asked = accountEpoch();

  if (effectiveId !== 'default') {
    const { data, error } = await supabase
      .from('bands')
      .update({ pricing_settings: normalized })
      .eq('id', effectiveId)
      .select('id');
    if (error) throw new Error(error.message || 'Pricing not saved');
    // RLS filters silently: no row back means nothing was saved.
    if (!Array.isArray(data) || data.length === 0) throw new Error('Pricing not saved');
  }

  // Saved, but its account has left the device: no copy stays.
  if (asked !== accountEpoch()) return normalized;
  setActiveCurrency(normalized.currency, effectiveId);
  try {
    localStorage.setItem(localKey, JSON.stringify(normalized));
  } catch (err) {
    console.warn('[pricing] Failed to cache pricing in localStorage:', err);
  }
  notifyBandPricingSaved(effectiveId);

  return normalized;
}

/**
 * The band's currency, alone: on a band with no price list yet nothing else is written
 * (it stays in its first setup); in a saved list only the currency changes. Throws like
 * saveBandPricingChanges, writing nothing, when the prices can't be read.
 */
export async function saveBandCurrency(bandId: string, currency: CurrencyCode): Promise<void> {
  const current = await getBandPricing(bandId);
  if (!isNeverSavedPricing(current)) {
    await saveBandPricingChanges(bandId, { currency });
    return;
  }
  if (current.currency === currency) return;
  const asked = accountEpoch();
  const { data, error } = await supabase.from('bands').update({ pricing_settings: { currency } }).eq('id', bandId).select('id');
  if (error) throw new Error(error.message || 'Currency not saved');
  // RLS filters silently: no row back means nothing was saved.
  if (!Array.isArray(data) || data.length === 0) throw new Error('Currency not saved');
  if (asked !== accountEpoch()) return;
  setActiveCurrency(currency, bandId);
  try { localStorage.setItem(`${STORAGE_KEY_PREFIX}${bandId}`, JSON.stringify({ currency })); } catch { /* storage unavailable */ }
  notifyBandPricingSaved(bandId);
}

/** The keys of `edited` that differ from `base` (what the form was loaded with), with their new values. */
export function changedPricingKeys(
  base: BandPricingSettings,
  edited: BandPricingSettings,
): Partial<BandPricingSettings> {
  const changes: Record<string, unknown> = {};
  const before = base as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(edited)) {
    if (key === 'band_id') continue;
    if (JSON.stringify(value) !== JSON.stringify(before[key])) changes[key] = value;
  }
  return changes as Partial<BandPricingSettings>;
}

/** The band's prices couldn't be read at Save: nothing was written. */
export class PricesNotReadError extends Error {
  constructor() {
    super('Pricing not read');
    this.name = 'PricesNotReadError';
  }
}

/**
 * Saves only `changes` over the band's settings as they are now: read again first, so
 * what another device changed meanwhile stays (bank details, signature…). Throws
 * PricesNotReadError, writing nothing, when they can't be read (the answer is this
 * device's copy or the app's defaults); saveBandPricing's errors otherwise.
 */
export async function saveBandPricingChanges(
  bandId: string,
  changes: Partial<BandPricingSettings>,
  opts?: {
    // Hands over the prices as read before the write, so a caller can put keys back.
    onRead?: (read: BandPricingSettings) => void;
    // Written only on a first setup (no price list saved yet) and only where the fresh read is
    // still empty: the band's logo and home base reach the quotes, nothing saved is overwritten.
    fillIfEmpty?: Partial<BandPricingSettings>;
    // Saved with the rates on the screen: they are the band's from now on, changed or not.
    ratesShown?: boolean;
  },
): Promise<BandPricingSettings> {
  const current = await getBandPricing(bandId);
  if (isFallbackPricing(current) || isCachedPricing(current)) throw new PricesNotReadError();
  opts?.onRead?.(current);
  const fills = isNeverSavedPricing(current)
    ? (Object.fromEntries(
        Object.entries(opts?.fillIfEmpty ?? {}).filter(([key]) => !current[key as keyof BandPricingSettings]),
      ) as Partial<BandPricingSettings>)
    : {};
  const next: BandPricingSettings = { ...current, ...fills, ...changes, band_id: bandId || 'default' };
  // The whole list is written, the app's rates too: said in it when they are still nobody's.
  if (ratesNeverSet(current) && !opts?.ratesShown && !MUSICIAN_RATE_KEYS.some((key) => key in changes)) next.rates_set = false;
  else delete next.rates_set;
  return saveBandPricing(next);
}

/** The same JSON whatever the key order (the database keeps object keys in its own order). */
const stableJson = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v,
  );

/**
 * Takes back a price list written on a first setup (the band had none) when what was just
 * written is still there: the row goes back to no price list, so the band stays in its first
 * setup. Changed meanwhile, or the prices can't be read: nothing is written. True when cleared.
 * `currency`: the band's before that list, which stays its own.
 */
export async function clearBandPricingIfUnchanged(bandId: string, written: BandPricingSettings, currency?: string): Promise<boolean> {
  if (!bandId || bandId === 'default') return false;
  const current = await getBandPricing(bandId);
  if (isFallbackPricing(current) || isCachedPricing(current) || isNeverSavedPricing(current)) return false;
  if (stableJson(current) !== stableJson(normalizeBandPricingSettings(written, bandId))) return false;
  const { data, error } = await supabase.from('bands').update({ pricing_settings: currency ? { currency } : null }).eq('id', bandId).select('id');
  if (error) throw new Error(error.message || 'Pricing not cleared');
  if (!Array.isArray(data) || data.length === 0) throw new Error('Pricing not cleared');
  try { localStorage.removeItem(`${STORAGE_KEY_PREFIX}${bandId}`); } catch { /* storage unavailable */ }
  notifyBandPricingSaved(bandId);
  return true;
}

const BRANDING_MAX_EDGE = 1200;
const BRANDING_MAX_BYTES = 3 * 1024 * 1024;

/**
 * Re-encode a picked image as PNG (or JPEG if still too big), max 1200px.
 * Handles HEIC from the iPhone camera roll and keeps quote PDFs light.
 */
async function normalizeBrandingImage(file: File): Promise<Blob> {
  if (file.size > PICKED_MAX_BYTES) throw new Error('Image too large');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unsupported image'));
      el.src = url;
    });
    const scale = Math.min(1, BRANDING_MAX_EDGE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const toBlob = (type: string, q?: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, q));
    const png = await toBlob('image/png');
    if (png && png.size <= BRANDING_MAX_BYTES) return png;
    const jpeg = await toBlob('image/jpeg', 0.85);
    if (jpeg && jpeg.size <= BRANDING_MAX_BYTES) return jpeg;
    throw new Error('Image too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(blob);
  });

export async function uploadBandBrandingAsset(
  bandId: string,
  file: File,
  assetType: 'logo' | 'signature'
): Promise<string> {
  const image = await normalizeBrandingImage(file);
  const ext = image.type === 'image/jpeg' ? 'jpg' : 'png';

  if (bandId && bandId !== 'default') {
    try {
      const path = `${bandId}/${assetType}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from('band-branding')
        .upload(path, image, { upsert: true, contentType: image.type });
      if (!error) {
        const { data } = supabase.storage.from('band-branding').getPublicUrl(path);
        if (data?.publicUrl) return data.publicUrl;
      } else {
        console.warn('[pricing] Branding upload failed, keeping it inline:', error.message);
      }
    } catch (err) {
      console.warn('[pricing] Branding upload failed, keeping it inline:', err);
    }
  }

  // Offline / demo / bucket missing: keep the (already downscaled) image inline.
  return blobToDataUrl(image);
}
