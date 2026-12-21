/**
 * Feedback 12-20 #127: the cancellation, payment and hotel terms the band
 * chose in the quote wizard reached neither the client page nor the PDF.
 * Now the snapshot carries them (`conditions`, one row each in the client's
 * language) and the PDF prints the same rows, on its single page and on the
 * proposal summary page; nothing leaves the page.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { conditionsKey, quoteConditionRows } from '@/lib/quoteConditions';
import type { Quote } from '@/app/data/quotes';

const PAGE_W = 1654;
const PAGE_H = 2339;
const MARGIN = 130;
let runs: { text: string; left: number; right: number; y: number; page: number }[] = [];
let pages = 0;
const CHAR_W = 11;

const fakeCtx = () => {
  const page = ++pages;
  const ctx: Record<string, unknown> = {
    font: '10px sans-serif',
    fillStyle: '#000000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: (s: string) => ({ width: String(s).length * CHAR_W }),
    fillText: (s: string, x: number, y: number, maxWidth?: number) => {
      const natural = String(s).length * CHAR_W;
      const w = maxWidth !== undefined ? Math.min(natural, maxWidth) : natural;
      const align = String(ctx.textAlign);
      const left = align === 'right' || align === 'end' ? x - w : align === 'center' ? x - w / 2 : x;
      runs.push({ text: String(s), left, right: left + w, y, page });
    },
  };
  return new Proxy(ctx, {
    get: (o, k) => (k in o ? o[k as string] : () => undefined),
    set: (o, k, v) => ((o[k as string] = v), true),
  });
};
let restore: () => void;
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  const was = { getContext: proto.getContext, toDataURL: proto.toDataURL };
  proto.getContext = function () {
    return fakeCtx();
  };
  proto.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  restore = () => Object.assign(proto, was);
});
afterAll(() => restore());
beforeEach(() => {
  runs = [];
  pages = 0;
});

const usd: BandPricingSettings = { ...DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' };
const gala: Partial<Quote> = {
  id: '33333333-3333-4333-8333-333333333333',
  quoteNumber: 'Q-2027-0031',
  clientName: 'Emma Brooks',
  clientEmail: 'emma@hudsonevents.example',
  eventName: 'Year-End Gala',
  eventDate: '2027-01-09',
  eventTimeStart: '20:00',
  venueName: 'The Foundry, Long Island City',
  guestCount: 180,
  currency: 'USD',
  baseFee: 4700,
  subtotal: 4700,
  total: 4700,
  vatRate: 0,
  depositPercentage: 30,
  musicians: [{ id: 'm1', name: 'Jordan', instrument: 'Vocals', fee: 600, isExternal: false, isAvailable: true }],
  createdAt: '2026-12-20T15:00:00Z',
  validityDays: 30,
  cancellationPolicy: 'strict',
  paymentMethods: ['bank_transfer', 'paypal'],
  accommodationMode: 'separate',
  accommodationRooms: 2,
  accommodationNights: 1,
  accommodationFee: 300,
};
const money = (n: number) => `$${n}`;
const all = () => runs.map((r) => r.text).join(' | ');

describe('the rows', () => {
  it('cancellation, how to pay, hotel, as the client reads them', () => {
    expect(quoteConditionRows(gala, 'en', money)).toEqual([
      { label: 'Cancellation', value: 'Strict: 50% refund up to 60 days before the event, no refund after that.' },
      { label: 'How to pay', value: 'Bank transfer or PayPal' },
      { label: 'Hotel', value: '2 rooms, 1 night, paid by the client: $300' },
    ]);
  });

  it('each hotel choice; none needed: no row', () => {
    const hotel = (q: Partial<Quote>) => quoteConditionRows({ ...q }, 'en', money).find((r) => r.label === 'Hotel')?.value;
    expect(hotel({ accommodationMode: 'included' })).toBe('Included in the price');
    expect(hotel({ accommodationMode: 'client_provided' })).toBe('Booked by the client');
    expect(hotel({ accommodationMode: 'separate' })).toBe('Paid by the client');
    expect(hotel({ accommodationMode: 'separate', accommodationRooms: 1, accommodationNights: 3 })).toBe('1 room, 3 nights, paid by the client');
    expect(hotel({ accommodationMode: 'none' })).toBeUndefined();
  });

  it('a custom policy is the band’s own words; the other languages are translated', () => {
    expect(quoteConditionRows({ cancellationPolicy: 'custom', cancellationTerms: 'Full refund until March 1.' }, 'en', money)).toEqual([
      { label: 'Cancellation', value: 'Full refund until March 1.' },
    ]);
    const it_ = quoteConditionRows(gala, 'it', money);
    expect(it_.map((r) => r.label)).not.toContain('Cancellation');
    expect(it_[1].value).toMatch(/^Bonifico/i);
  });

  it('the usual terms add nothing to the content key (an old quote keeps its version); another choice does', () => {
    expect(conditionsKey({})).toBeNull();
    expect(conditionsKey({ cancellationPolicy: 'moderate', paymentMethods: ['bank_transfer'], accommodationMode: 'included' })).toBeNull();
    expect(conditionsKey({ cancellationPolicy: 'strict' })).not.toBeNull();
    expect(conditionsKey(gala)).not.toBe(conditionsKey({ ...gala, paymentMethods: ['cash'] }));
  });
});

describe('the client page snapshot', () => {
  it('carries the rows', () => {
    const snap = buildClientQuoteSnapshot(gala, 'en');
    expect(snap.conditions?.map((r) => r.label)).toEqual(['Cancellation', 'How to pay', 'Hotel']);
    expect(snap.conditions?.[2].value).toMatch(/^2 rooms, 1 night, paid by the client: \$300(\.00)?$/);
    expect(buildClientQuoteSnapshot({ ...gala, cancellationPolicy: undefined, paymentMethods: [], accommodationMode: 'none' }, 'en').conditions).toBeUndefined();
  });
});

describe('the PDF', () => {
  it('the single page prints the conditions, inside the page', async () => {
    await generateQuotePdf(gala, 'Velvet Static', usd, 'en');
    expect(all()).toContain('BOOKING CONDITIONS');
    expect(all()).toContain('Strict: 50% refund up to 60 days before the event, no refund after that.');
    expect(all()).toContain('Bank transfer or PayPal');
    expect(all()).toMatch(/2 rooms, 1 night, paid by the client: \$300/);
    const out = runs.filter((r) => r.left < MARGIN - 1 || r.right > PAGE_W - MARGIN + 1 || r.y > PAGE_H);
    expect(out.map((r) => r.text)).toEqual([]);
  });

  it('the proposal summary page too, every row on the page', async () => {
    const opt = (n: number) => ({
      id: `o${n}`, label: `Option ${n}`, musiciansCount: n + 3, instrumentsSummary: 'Vocals, guitar, bass, drums',
      grossFee: 4000 + n * 500, discountPercent: 0, discountAmount: 0, netSubtotal: 4000 + n * 500, vatRate: 0, vatAmount: 0,
      totalWithVat: 4000 + n * 500, depositPercentage: 30, depositAmount: 1200,
    });
    await generateQuotePdf(
      { ...gala, includeProposalSummary: true, quoteOptions: [opt(1), opt(2), opt(3)] as unknown as Quote['quoteOptions'] },
      'Velvet Static',
      usd,
      'en',
    );
    const summaryPage = runs.find((r) => r.text === 'Payment Terms:')?.page;
    expect(summaryPage).toBeDefined();
    const summary = runs.filter((r) => r.page === summaryPage);
    const text = summary.map((r) => r.text).join(' | ');
    expect(text).toContain('Cancellation:');
    expect(text).toContain('Bank transfer or PayPal');
    expect(text).toContain('Hotel:');
    expect(summary.filter((r) => r.y > PAGE_H || r.right > PAGE_W - MARGIN + 1).map((r) => r.text)).toEqual([]);
  });
});
