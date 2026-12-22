/**
 * Duo shot 12-17 (audit 02 #7): an option's page in the quote PDF listed the
 * option's whole fee as MAIN BAND and the extras (production, added items) under
 * it again, so its lines added up to more than its subtotal. An option's fee
 * includes the extras (245 moves the lineup fee by the difference on accept):
 * the band's line on its page is the fee less the extras.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import type { Quote, QuotePackageOption } from '@/app/data/quotes';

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

const option = (id: string, name: string, musicians: number, grossFee: number): QuotePackageOption => ({
  id, name, label: name, lineupLabel: `${musicians} Musicians`, musiciansCount: musicians,
  instrumentsSummary: '', instrumentsDetail: '', grossFee, discountPercent: 0, discountAmount: 0,
  netSubtotal: grossFee, vatRate: 0, vatAmount: 0, totalWithVat: grossFee, depositPercentage: 30,
  depositAmount: Math.round(grossFee * 0.3),
});
// Lineup $6,800 + sound $1,200 + ceremony trio $900: extras $2,100.
const quote: Partial<Quote> = {
  quoteNumber: 'Q-2026-0042',
  clientName: 'Ava Chen',
  eventName: 'Chen–Ramirez Wedding',
  eventDate: '2027-06-12',
  createdAt: '2026-11-30T15:00:00Z',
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
  includeProposalSummary: true,
  quoteOptions: [option('a', '6pc Lineup', 6, 8900), option('b', '8pc Lineup', 8, 10000)],
};
const us: BandPricingSettings = { ...DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' };
const onPage = (p: number) => drawn.filter((d) => d.page === p).map((d) => d.text);

// Run-4 #5: every rate printed is the one the quote keeps (deposit 2 decimals, tax 3).
describe('the quote PDF, rates', () => {
  it('the comparison page prints the rates as kept, like each option page', async () => {
    const fine = { ...quote, vatExempt: false, vatRate: 8.3125, depositPercentage: 33.333,
      quoteOptions: quote.quoteOptions!.map((o) => ({ ...o, vatRate: 8.3125, depositPercentage: 33.333 })) };
    await generateQuotePdf(fine, 'Hudson Brass Co.', us, 'en');
    const all = drawn.map((d) => d.text).join(' | ');
    expect(all).not.toMatch(/33\.333|8\.3125/);
    expect(all).toMatch(/33\.33%/);
    expect(all).toMatch(/8\.313%/);
  });
});

// Codex r7 #8: the comparison page's payment terms follow the quote's real deposit (none when it asks none).
describe('the quote PDF, payment terms', () => {
  it('a 33.33% deposit: the terms say 33.33%, not the built-in 30%', async () => {
    await generateQuotePdf({ ...quote, depositPercentage: 33.333 }, 'Hudson Brass Co.', us, 'en');
    const all = drawn.map((d) => d.text).join(' | ');
    // Codex r8 #9: the built-in deadline kept (the balance on the event date), never "before the event".
    expect(all).toMatch(/33\.33% deposit upon booking; 66\.67% balance due on event date\./);
    expect(all).not.toMatch(/balance due before event/);
    expect(all).not.toMatch(/30% deposit upon booking/);
  });
  it('no deposit: no deposit row, and the terms say so', async () => {
    await generateQuotePdf({ ...quote, depositRequired: false, depositPercentage: 30,
      quoteOptions: quote.quoteOptions!.map((o) => ({ ...o, depositPercentage: 0, depositAmount: 0 })) }, 'Hudson Brass Co.', us, 'en');
    const all = drawn.map((d) => d.text).join(' | ');
    expect(all).toMatch(/No deposit; full payment due on the event date\./);
    expect(all).not.toMatch(/Advance Deposit/);
    expect(all).not.toMatch(/30% deposit upon booking/);
  });
});

describe('the quote PDF, an option page', () => {
  it('the band line is the option fee less the extras, so the lines add up to the subtotal', async () => {
    await generateQuotePdf(quote, 'Hudson Brass Co.', us, 'en');
    const b = [...new Set(drawn.map((d) => d.page))].find((p) => onPage(p).includes('8pc Lineup') || onPage(p).some((t) => /8-piece band/.test(t)));
    expect(b).toBeDefined();
    const page = onPage(b!);
    // $10,000 all in: the band $7,900, sound $1,200, the trio $900.
    expect(page).toContain('$7,900');
    expect(page).toContain('$1,200');
    expect(page).toContain('$900');
    expect(page.filter((t) => t === '$10,000').length).toBeGreaterThan(0);
    const a = [...new Set(drawn.map((d) => d.page))].find((p) => onPage(p).some((t) => /6-piece band/.test(t)));
    expect(onPage(a!)).toContain('$6,800');
  });
});
