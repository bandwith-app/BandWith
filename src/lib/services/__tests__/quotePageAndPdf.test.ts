/**
 * The client reads a quote twice: on its page and in its PDF. Both say the
 * same facts (hub, Dec 22: a quote with a count but no named musicians was a
 * "6-piece band" on the page and a "4-piece band" in the PDF).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { buildClientQuoteSnapshot, clientLinkMessage } from '../quoteLinks';
import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import type { Quote, QuotePackageOption } from '@/app/data/quotes';

// jsdom has no canvas: a 2D context that records what is written.
let texts: string[] = [];
let restore: () => void;
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  const was = { getContext: proto.getContext, toDataURL: proto.toDataURL };
  proto.getContext = () => {
    const ctx: Record<string, unknown> = {
      measureText: (s: string) => ({ width: String(s).length * 10 }),
      fillText: (s: string) => texts.push(String(s)),
    };
    return new Proxy(ctx, { get: (o, k) => (k in o ? o[k as string] : () => undefined), set: (o, k, v) => ((o[k as string] = v), true) });
  };
  proto.toDataURL = () => 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  restore = () => Object.assign(proto, was);
});
afterAll(() => restore());
beforeEach(() => { texts = []; });

const band: BandPricingSettings = { ...DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', core_members_count: 4 };
const base: Partial<Quote> = {
  quoteNumber: 'Q-2026-0042', clientName: 'Ava Chen', eventName: 'Chen Wedding', eventDate: '2027-06-12',
  currency: 'USD', baseFee: 3000, subtotal: 3000, vatExempt: true, depositPercentage: 30, productionTier: 'none',
  numberOfSets: 3, setDuration: 45,
};
const both = async (q: Partial<Quote>, settings = band) => {
  await generateQuotePdf(q, 'Hudson Brass Co.', settings, 'en');
  return { page: buildClientQuoteSnapshot(q, 'en', settings), pdf: texts };
};
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: `Player ${i}`, instrument: 'Trumpet', fee: 0 })) as unknown as Quote['musicians'];
const option = (id: string, musiciansCount: number, grossFee: number, more: Partial<QuotePackageOption> = {}): QuotePackageOption => ({
  id, name: id, label: id, lineupLabel: '', musiciansCount, instrumentsSummary: '', instrumentsDetail: '',
  grossFee, discountPercent: 0, discountAmount: 0, netSubtotal: grossFee, vatRate: 0, vatAmount: 0, totalWithVat: grossFee,
  depositPercentage: 30, depositAmount: grossFee * 0.3, ...more,
});

describe('the page and the PDF say the same band size', () => {
  it.each([
    ['a count saved', { musicianCount: 6 }, '6-piece band'],
    ['a package, nobody named yet', { musicianCount: 8, musicians: [] }, '8-piece band'],
    ['a package larger than the names: never "Solo"', { musicianCount: 5, musicians: people(1) }, '5-piece band'],
    ['a package as large as the names', { musicianCount: 5, musicians: people(5) }, '5-piece band'],
    ['a package smaller than the names: the names', { musicianCount: 4, musicians: people(5) }, '5-piece band'],
    ['named musicians, no package', { musicians: people(5) }, '5-piece band'],
    ['nothing saved: the band’s usual size', {}, '4-piece band'],
  ] as [string, Partial<Quote>, string][])('%s', async (_, q, size) => {
    const { page, pdf } = await both({ ...base, ...q });
    expect(page.lineup).toBe(size);
    expect(page.items[0].detail).toBe(size);
    expect(pdf).toContain(size);
    expect(pdf.filter((s) => /-piece band$/.test(s) && s !== size)).toEqual([]);
  });

  it('nothing saved, a band with no usual size: the same guess', async () => {
    const { page, pdf } = await both(base, { ...band, core_members_count: 0 });
    expect(page.lineup).toBe('6-piece band');
    expect(pdf).toContain('6-piece band');
  });

  it('meals are for as many people as the band', async () => {
    const { page, pdf } = await both({ ...base, musicianCount: 6, mealsIncluded: false, mealsFee: 120 });
    expect(page.items[page.items.length - 1].detail).toBe('6 persons');
    expect(pdf).toContain('6 persons');
  });

  it('the option the client chose: its size and its sets, also when the page is published again', async () => {
    const options = [option('opt-1', 4, 3000), option('opt-2', 6, 4200, { setsCount: 2, setDurationMinutes: 60 })];
    const { page, pdf } = await both({ ...base, baseFee: 4200, subtotal: 4200, musicians: people(4), quoteOptions: options, includeProposalSummary: false, acceptedOptionId: 'opt-2' });
    expect(page.lineup).toBe('6-piece band');
    expect(page.items[0].detail).toBe('6-piece band');
    expect(pdf).toContain('6-piece band');
    expect(page.sets).toBe('Includes 2 sets of 60 minutes or equivalent');
    expect(pdf).toContain(page.sets);
  });

  // The key of the commit before (#771), where the names alone made the size.
  it('a package larger than the names is not a new version of a quote already sent', () => {
    const q = { ...base, musicians: people(1), mealsIncluded: false, mealsFee: 120 };
    const sent = buildClientQuoteSnapshot(q, 'en', band);
    const again = buildClientQuoteSnapshot({ ...q, musicianCount: 5 }, 'en', band);
    expect(sent.lineup).toBe('Solo');
    expect(again.lineup).toBe('5-piece band');
    expect([again.contentKey, again.keyBase]).toEqual([sent.contentKey, sent.keyBase]);
  });

  it('that size is not a new version of the page for the client', () => {
    const q = { ...base, musicians: people(4), quoteOptions: [option('opt-1', 4, 3000), option('opt-2', 6, 4200)] };
    expect(buildClientQuoteSnapshot({ ...q, acceptedOptionId: 'opt-2' }, 'en', band).contentKey).toBe(buildClientQuoteSnapshot(q, 'en', band).contentKey);
  });
});

describe('the page and the PDF say the same other facts', () => {
  it('each option its own sets', async () => {
    const { page, pdf } = await both({ ...base, includeProposalSummary: true, quoteOptions: [option('opt-1', 4, 3000, { setsCount: 2, setDurationMinutes: 60 }), option('opt-2', 6, 4200)] });
    expect(page.options?.map((o) => o.choice?.sets)).toEqual(['Includes 2 sets of 60 minutes or equivalent', 'Includes 3 sets of 45 minutes or equivalent']);
    for (const o of page.options ?? []) expect(pdf).toContain(o.choice?.sets);
    // The comparison names both, not the quote's own.
    expect(pdf.join(' ')).toContain('2 dynamic sets of 60 minutes (or custom equivalent schedule) / 3 dynamic sets of 45 minutes');
  });

  it('each option its own size, on the band’s line and the meals’', async () => {
    const { page, pdf } = await both({ ...base, subtotal: 3120, mealsIncluded: false, mealsFee: 120, includeProposalSummary: true, quoteOptions: [option('opt-1', 4, 3120), option('opt-2', 6, 4200)] });
    expect(page.options?.map((o) => o.choice?.items.map((i) => i.detail))).toEqual([['4-piece band', '4 persons'], ['6-piece band', '6 persons']]);
    for (const s of ['4-piece band', '4 persons', '6-piece band', '6 persons']) expect(pdf).toContain(s);
  });

  it('one option left is no choice: the PDF has the price the client accepts on the page', async () => {
    const { page, pdf } = await both({ ...base, includeProposalSummary: true, quoteOptions: [option('opt-2', 6, 4200)] });
    expect(page.options).toBeUndefined();
    expect(pdf).toContain(page.totalLabel);
    expect(pdf).not.toContain('$4,200');
  });

  it('a currency with no sign of its own here is never written in euros', async () => {
    const { page, pdf } = await both({ ...base, currency: 'CAD' });
    expect(page.totalLabel).toBe('CA$3,000');
    expect(pdf).toContain('CA$3,000');
    expect(pdf.join(' ')).not.toContain('€');
  });

  it('the comparison: the quote’s deposit where an option has none, and no sound promised without production', async () => {
    const bare = (id: string, size: number, fee: number) => option(id, size, fee, { depositPercentage: undefined, depositAmount: 0 } as unknown as Partial<QuotePackageOption>);
    const { page, pdf } = await both({ ...base, includeProposalSummary: true, quoteOptions: [bare('opt-1', 4, 3000), bare('opt-2', 6, 4200)] });
    expect(page.options?.map((o) => o.choice?.deposit?.amount)).toEqual([900, 1260]);
    const row = pdf.indexOf('Advance Deposit (30%)');
    expect(pdf.slice(row + 1, row + 3)).toEqual(['$900', '$1,260']);
    expect(pdf.join(' ')).not.toMatch(/sound system|Audio & Production/);
  });

  it('production that is neither included nor priced is not a line', async () => {
    const { page, pdf } = await both({ ...base, productionTier: 'standard', soundIncluded: false, soundFee: 0, lightsFee: 0 });
    expect(page.items).toHaveLength(1);
    expect(pdf).not.toContain('MUSICAL PRODUCTION');
  });

  it('the deposit: asked, not asked, over 100%', async () => {
    const asked = await both(base);
    expect(asked.page.deposit).toMatchObject({ percent: 30, amount: 900 });
    expect(asked.pdf).toContain('Deposit 30%');
    texts = [];
    const none = await both({ ...base, depositRequired: false });
    expect(none.page.deposit).toBeNull();
    expect(none.pdf.join(' ')).not.toMatch(/Deposit \d/);
    texts = [];
    const over = await both({ ...base, depositPercentage: 120 });
    expect(over.page.deposit?.percent).toBe(100);
    expect(over.pdf).toContain('Deposit 100%');
  });
});

// Two-day walk, Dec 25: a client got "Wedding - Dana Whitfield" and "4-piece band"; nobody had said either.
describe('what nobody chose is not said to the client', () => {
  const plain = { ...base, clientName: 'Dana Whitfield', eventName: 'Dana Whitfield', eventType: '' as Quote['eventType'] };
  it('no title: the day is the title, on the page, in the PDF and in the message', async () => {
    const { page, pdf } = await both({ ...plain, musicians: people(5) });
    expect(page.title).toBe('June 12, 2027');
    expect(page.eventType).toBeNull();
    expect(pdf).toContain('JUNE 12, 2027');
    expect(pdf.join(' ')).not.toMatch(/wedding/i);
    const text = clientLinkMessage(plain, { bandName: 'Hudson Brass Co.', url: 'https://x.test', lang: 'en', kind: 'sent', total: '$3,000' });
    expect(text).toContain('Hudson Brass Co. sent you a quote for June 12, 2027: $3,000.');
  });
  it('a title the band wrote stays', async () => {
    expect((await both({ ...plain, eventName: 'Garden party' })).page.title).toBe('Garden party');
  });
  it('nobody picked to play: no size', async () => {
    const { page, pdf } = await both({ ...plain, musicians: [], musicianCount: 0 });
    expect(page.lineup).toBeNull();
    expect(page.items[0].detail).toBeNull();
    expect(pdf.join(' ')).not.toMatch(/-piece band|Solo/);
  });
});
