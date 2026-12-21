import { describe, it, expect } from 'vitest';
import { DEFAULT_BAND_PRICING, normalizeBandPricingSettings, resetRatesAndServices, type BandPricingSettings } from '../pricing';

/**
 * Case 131 (12-20): "Reset to recommended defaults" put the whole price list back to the
 * app's defaults, so once saved the band lost its currency, tax, bank account, signer,
 * signature, tax ID, phone, country, home base, logo and contacts. Only rates and services go back.
 */
const band = (): BandPricingSettings =>
  normalizeBandPricingSettings(
    {
      currency: 'USD',
      country: 'US',
      default_vat_rate: 0,
      default_deposit_rate: 50,
      default_validity_days: 14,
      base_musician_rate: 333,
      pricing_mode: 'flat_packages',
      travel_rate_per_km: 1.2,
      production_standard_fee: 999,
      custom_services: [],
      band_origin_address: '48 Ingraham St, Brooklyn, NY',
      band_origin_lat: 40.7068,
      band_origin_lng: -73.9339,
      band_logo_url: 'https://example.com/logo.png',
      brand_color: '#123456',
      signature_url: 'data:image/png;base64,AAAA',
      signer_name: 'Leo M.',
      signer_role: 'Band leader',
      bank_region: 'us',
      bank_account_holder: 'Velvet Static LLC',
      bank_account_number: '000123456789',
      bank_routing_number: '110000000',
      bank_name: 'Demo Bank',
      stripe_payment_link: 'https://buy.stripe.com/test_velvetstatic',
      default_payment_terms: '30% deposit, balance on the day',
      contact_email: 'booking@velvetstatic.example',
      contact_phone: '+1 917 555 0101',
      website: 'velvetstatic.example',
      legal_company_name: 'Velvet Static LLC',
      tax_vat_id: '12-3456789',
      legal_address: '48 Ingraham St, Brooklyn, NY 11237',
    },
    'band-1',
  );

describe('resetRatesAndServices (131)', () => {
  it('puts rates and services back to the defaults', () => {
    const next = resetRatesAndServices(band());
    expect(next.base_musician_rate).toBe(DEFAULT_BAND_PRICING.base_musician_rate);
    expect(next.pricing_mode).toBe(DEFAULT_BAND_PRICING.pricing_mode);
    expect(next.travel_rate_per_km).toBe(DEFAULT_BAND_PRICING.travel_rate_per_km);
    expect(next.production_standard_fee).toBe(DEFAULT_BAND_PRICING.production_standard_fee);
    expect(next.custom_services).toEqual(DEFAULT_BAND_PRICING.custom_services);
    expect(next.lineup_packages).toEqual(DEFAULT_BAND_PRICING.lineup_packages);
  });

  it('keeps currency, tax, terms, home base, branding, signature, bank and contacts', () => {
    const before = band();
    const next = resetRatesAndServices(before);
    for (const key of [
      'band_id', 'currency', 'country', 'default_vat_rate', 'default_deposit_rate', 'default_validity_days',
      'band_origin_address', 'band_origin_lat', 'band_origin_lng', 'band_logo_url', 'brand_color',
      'signature_url', 'signer_name', 'signer_role', 'bank_region', 'bank_account_holder', 'bank_account_number',
      'bank_routing_number', 'bank_name', 'stripe_payment_link', 'default_payment_terms', 'contact_email',
      'contact_phone', 'website', 'legal_company_name', 'tax_vat_id', 'legal_address',
    ] as const) {
      expect(next[key], key).toEqual(before[key]);
    }
  });

  it('never hands out the defaults\' own lists', () => {
    const next = resetRatesAndServices(band());
    expect(next.custom_services).not.toBe(DEFAULT_BAND_PRICING.custom_services);
    expect(next.lineup_packages).not.toBe(DEFAULT_BAND_PRICING.lineup_packages);
  });
});
