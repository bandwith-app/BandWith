/**
 * Quote + invoice redesign ("Stage ticket", approved 11-30): the quote PDF
 * reads like the client's page. The event and the total on one ticket in
 * the band's colour (BandWith ink + lime by default), the items, the
 * payment plan (accept → deposit → balance), how to pay, and a footer with
 * page numbers. No filler text the band never wrote, no fake signature, and
 * a US band's quote says "Sales tax" and writes dates the US way.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import type { Quote } from '@/app/data/quotes';

// jsdom has no canvas: a 2D context that records what is drawn.
let drawn: { text: string; font: string; page: number }[] = [];
let fills: string[] = [];
let pages = 0;
const fakeCtx = () => {
  const page = ++pages;
  const ctx: Record<string, unknown> = {
    font: '10px sans-serif',
    fillStyle: '#000000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: (s: string) => ({ width: String(s).length * 10 }),
    fillText: (s: string) => drawn.push({ text: String(s), font: String(ctx.font), page }),
    fill: () => fills.push(String(ctx.fillStyle)),
    fillRect: () => fills.push(String(ctx.fillStyle)),
  };
  return new Proxy(ctx, {
    get: (o, k) => (k in o ? o[k as string] : () => undefined),
    set: (o, k, v) => ((o[k as string] = v), true),
  });
};
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
let restore: () => void;
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  const was = { getContext: proto.getContext, toDataURL: proto.toDataURL };
  proto.getContext = function () {
    return fakeCtx();
  };
  proto.toDataURL = () => JPEG;
  restore = () => Object.assign(proto, was);
});
afterAll(() => restore());
beforeEach(() => {
  drawn = [];
  fills = [];
  pages = 0;
});

const quote: Partial<Quote> = {
  quoteNumber: 'Q-2026-0042',
  clientName: 'Ava Chen',
  clientEmail: 'ava.chen@example.com',
  eventName: 'Chen–Ramirez Wedding',
  eventDate: '2027-06-12',
  venueName: 'The Foundry',
  venueCity: 'Long Island City, NY',
  guestCount: 150,
  createdAt: '2026-11-30T15:00:00Z',
  validityDays: 30,
  currency: 'USD',
  baseFee: 6800,
  subtotal: 8900,
  total: 8900,
  vatExempt: true,
  depositPercentage: 30,
  productionTier: 'pro',
  soundIncluded: false,
  soundFee: 1200,
  customItems: [{ name: 'Ceremony trio', description: 'Strings · 30 min', price: 900, quantity: 1 }] as Quote['customItems'],
};
const us: BandPricingSettings = {
  ...DEFAULT_BAND_PRICING,
  country: 'US',
  currency: 'USD',
  signer_name: 'Jordan Lee',
  signer_role: 'Band leader',
  contact_email: 'hello@hudsonbrass.co',
  bank_account_holder: 'Hudson Brass Co. LLC',
  bank_account_number: '000123456789',
  bank_routing_number: '110000000',
};
const texts = () => drawn.map((d) => d.text);
const all = () => texts().join(' | ');

describe('the quote PDF, Stage ticket', () => {
  it('a US band: "Sales tax", US dates, the document named QUOTE', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    expect(all()).toContain('Sales tax (exempt)');
    expect(all()).not.toMatch(/\bVAT\b/);
    expect(texts()).toContain('QUOTE');
    expect(texts()).toContain('Nov 30, 2026');
    expect(texts()).toContain('Dec 30, 2026');
    expect(all()).not.toMatch(/30\/11\/2026/);
  });

  it('the event and the total on one ticket, in BandWith ink + lime by default', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    expect(texts()).toContain('CHEN–RAMIREZ WEDDING');
    expect(texts()).toContain('$8,900');
    expect(texts()).toContain('FOR AVA CHEN');
    expect(fills).toContain('#050505');
    expect(fills).toContain('#D5FB46');
  });

  it('the band\'s own colour, when it set one', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', { ...us, brand_color: '#0e5e6f' }, 'en');
    expect(fills).toContain('#0E5E6F');
    expect(fills).not.toContain('#D5FB46');
  });

  it('the payment plan: accept, the deposit, the balance', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    const t = all();
    expect(t).toContain('Payment plan');
    expect(t).toContain('Deposit $2,670');
    expect(t).toContain('Balance $6,230');
  });

  it('how to pay: the bank details the band set, one per line', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    expect(texts()).toContain('000123456789');
    expect(texts()).toContain('110000000');
  });

  it('a payment link: a QR code to scan and pay by card, next to the link itself', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', { ...us, stripe_payment_link: 'https://buy.stripe.com/test_demo' }, 'en');
    expect(texts()).toContain('Scan to pay by card');
    expect(texts()).toContain('buy.stripe.com/test_demo');
    // The code itself: dark modules drawn in ink.
    expect(fills.filter((f) => f === '#000000').length).toBeGreaterThan(100);
  });

  it('no payment link: no QR code', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    expect(texts()).not.toContain('Scan to pay by card');
    expect(fills.filter((f) => f === '#000000').length).toBe(0);
  });

  it('nothing the band never wrote: no instrument filler, no default role, no fake signature', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', { ...us, signer_role: '' }, 'en');
    const t = all();
    expect(t).not.toContain('e.g. Drums');
    expect(t).not.toContain('Musical Director and Musician');
    expect(texts().filter((s) => s === 'Jordan Lee')).toHaveLength(1);
    expect(drawn.some((d) => /italic/.test(d.font))).toBe(false);
  });

  it('a footer on every page: the band, the page number', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    expect(texts()).toContain('Page 1 of 1');
  });

  it('a long quote flows onto a second page instead of running off the first', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ name: `Extra ${i + 1}`, description: `Extra ${i + 1}`, price: 100, quantity: 1 }));
    await generateQuotePdf({ ...quote, customItems: many as Quote['customItems'] }, 'Hudson Brass Co.', us, 'en');
    // 12-02: the details are labelled lines now (taller items), so the end may reach a third page.
    const total = Number(texts().find((t) => /^Page 1 of \d+$/.test(t))?.split(' of ')[1]);
    expect(total).toBeGreaterThanOrEqual(2);
    expect(texts()).toContain(`Page ${total} of ${total}`);
    expect(drawn.find((d) => d.text === 'EXTRA 40')?.page).toBeGreaterThanOrEqual(2);
  });

  it('the client\'s language: Italian dates and words', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', { ...us, country: 'IT', currency: 'EUR' }, 'it');
    expect(texts()).toContain('PREVENTIVO');
    expect(texts()).toContain('Pagina 1 di 1');
  });

  it('F9: a yes the band recorded is said with who recorded it; without that it reads as before', async () => {
    await generateQuotePdf(quote, 'Velvet Static', us, 'en', { markedBy: 'Leo Rivera' });
    expect(drawn.map((d) => d.text)).toEqual(expect.arrayContaining(['Accepted', 'Marked as accepted by Leo Rivera']));
    drawn = [];
    await generateQuotePdf(quote, 'Velvet Static', us, 'en');
    expect(drawn.map((d) => d.text)).toContain('Accept');
    expect(drawn.some((d) => /Marked as accepted/.test(d.text))).toBe(false);
  });
});
