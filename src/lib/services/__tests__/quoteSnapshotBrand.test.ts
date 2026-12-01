/**
 * Quote + invoice redesign: the client's page wears the band's logo and
 * colour, and a US band's quote says "Sales tax", not "VAT". Neither is a
 * new version of the quote for the client (contentKey unchanged).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));

import { buildClientQuoteSnapshot } from '../quoteLinks';
import type { Quote } from '@/app/data/quotes';

const quote: Partial<Quote> = {
  quoteNumber: 'Q-2026-0042',
  clientName: 'Ava Chen',
  clientEmail: 'ava.chen@example.com',
  eventName: 'Chen–Ramirez Wedding',
  eventDate: '2027-06-12',
  currency: 'USD',
  baseFee: 8900,
  subtotal: 8900,
  total: 8900,
  vatExempt: true,
};

describe('the band brand in the client summary', () => {
  it('carries the band colour and logo the band set', () => {
    const snap = buildClientQuoteSnapshot(quote, 'en', {
      brand_color: '#0e5e6f',
      band_logo_url: 'https://x.supabase.co/storage/v1/object/public/band-branding/b/logo-1.png',
    });
    expect(snap.brand).toEqual({ color: '#0E5E6F', logo: 'https://x.supabase.co/storage/v1/object/public/band-branding/b/logo-1.png' });
  });

  it('nothing set (or an inline logo): no brand, the page keeps the BandWith look', () => {
    expect(buildClientQuoteSnapshot(quote, 'en', {}).brand).toBeUndefined();
    expect(buildClientQuoteSnapshot(quote, 'en', { band_logo_url: 'data:image/png;base64,AAAA' }).brand).toBeUndefined();
  });

  it('a new colour or logo is not a new version of the quote for the client', () => {
    const plain = buildClientQuoteSnapshot(quote, 'en', {});
    const branded = buildClientQuoteSnapshot(quote, 'en', { brand_color: '#0E5E6F', band_logo_url: 'https://x.co/l.png' });
    expect(branded.contentKey).toBe(plain.contentKey);
  });
});

describe('the tax line of a US band', () => {
  it('says "Sales tax", not "VAT"', () => {
    expect(buildClientQuoteSnapshot(quote, 'en', { country: 'US' }).vatLabel).toBe('Sales tax (exempt)');
    expect(buildClientQuoteSnapshot({ ...quote, vatExempt: false, vatRate: 8.875 }, 'en', { country: 'US' }).vatLabel).toBe('Sales tax 8.875%');
  });

  it('other countries keep their wording (VAT / IVA)', () => {
    expect(buildClientQuoteSnapshot({ ...quote, vatExempt: false, vatRate: 22 }, 'en', { country: 'IT' }).vatLabel).toBe('VAT 22%');
  });

  it('the new wording is not a new version of a quote already sent', () => {
    const before = buildClientQuoteSnapshot(quote, 'en', {});
    const us = buildClientQuoteSnapshot(quote, 'en', { country: 'US' });
    expect(us.contentKey).toBe(before.contentKey);
  });
});
