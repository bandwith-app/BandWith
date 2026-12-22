/**
 * Feedback 12-20 #127: the cancellation, payment and hotel terms the band
 * chose in the quote wizard reached neither the client page nor the PDF.
 * Now the snapshot carries them (`conditions`, one row each in the client's
 * language) and the PDF prints the same rows, on its single page and on the
 * proposal summary page; nothing leaves the page.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { supabase } from '@/lib/supabase';
import { generateQuotePdf, summaryRowChunks } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import { buildClientQuoteSnapshot, publishQuoteLink } from '../quoteLinks';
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

// ---------------------------------------------------------------- review of #127

const FOOT_Y = PAGE_H - 150;
const BOTTOM = FOOT_Y - 40;
const words = (n: number, end: string, w = 'term') => `${Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ')} ${end}`;
/** Everything drawn above the footer (the footer itself sits at FOOT_Y + 24). */
const body = () => runs.filter((r) => r.y !== FOOT_Y + 24);

describe('review M4: the band’s own text is never cut', () => {
  it('the layout math: a short row moves whole, a long one carries over, every line placed once', () => {
    expect(summaryRowChunks(3, 2000, 2149, 188)).toEqual([{ from: 0, to: 3, newPage: false }]);
    // 3 lines need 44 + 48 = 92 px: from 2100 they do not fit before 2149.
    expect(summaryRowChunks(3, 2100, 2149, 188)).toEqual([{ from: 0, to: 3, newPage: true }]);
    const long = summaryRowChunks(9, 2000, 2149, 188);
    expect(long[0]).toEqual({ from: 0, to: 5, newPage: false });
    expect(long[1]).toEqual({ from: 5, to: 9, newPage: true });
    // Every line once, in order, and no piece past the bottom.
    for (const [lines, y] of [[1, 2140], [30, 1500], [200, 188], [7, 2120]] as const) {
      const chunks = summaryRowChunks(lines, y, 2149, 188);
      expect(chunks[0].from).toBe(0);
      expect(chunks[chunks.length - 1].to).toBe(lines);
      chunks.forEach((c, i) => i && expect(c.from).toBe(chunks[i - 1].to));
      let at = y;
      for (const c of chunks) {
        if (c.newPage) at = 188;
        at += 44 + (c.to - c.from - 1) * 24;
        expect(at).toBeLessThanOrEqual(2149);
      }
    }
  });

  it('the single page: a 600-character cancellation is printed whole, over two pages if needed', async () => {
    const custom = words(80, 'ENDOFPOLICY').slice(-600);
    await generateQuotePdf({ ...gala, cancellationPolicy: 'custom', cancellationTerms: custom, clientNotes: words(150, 'NOTES', 'note') }, 'Velvet Static', usd, 'en');
    const printed = runs.map((r) => r.text).join(' ');
    expect(printed).toContain('ENDOFPOLICY');
    for (const w of custom.split(' ').slice(1)) expect(printed).toContain(w);
    expect(body().filter((r) => r.y > BOTTOM).map((r) => r.text)).toEqual([]);
  });

  it('the summary page: 3 options, a long custom policy, long payment terms and a hotel fee: whole, carried over', async () => {
    const opt = (n: number) => ({
      id: `o${n}`, label: `Option ${n}`, musiciansCount: n + 3, instrumentsSummary: 'Vocals, guitar, bass, drums',
      grossFee: 4000 + n * 500, discountPercent: 0, discountAmount: 0, netSubtotal: 4000 + n * 500, vatRate: 0, vatAmount: 0,
      totalWithVat: 4000 + n * 500, depositPercentage: 30, depositAmount: 1200,
    });
    const custom = words(80, 'ENDOFPOLICY').slice(-600);
    await generateQuotePdf(
      {
        ...gala,
        cancellationPolicy: 'custom',
        cancellationTerms: custom,
        paymentTermsText: words(260, 'ENDOFTERMS', 'pay'),
        includeProposalSummary: true,
        quoteOptions: [opt(1), opt(2), opt(3)] as unknown as Quote['quoteOptions'],
      },
      'Velvet Static',
      usd,
      'en',
    );
    const first = runs.find((r) => r.text === 'Payment Terms:')!.page;
    const summary = runs.filter((r) => r.page >= first);
    const text = summary.map((r) => r.text).join(' ');
    expect(text).toContain('ENDOFPOLICY');
    expect(text).toContain('ENDOFTERMS');
    expect(text).toMatch(/2 rooms, 1 night, paid by the client: \$300/);
    // It did not fit one page: the table goes on, under its header again.
    expect(new Set(summary.map((r) => r.page)).size).toBeGreaterThan(1);
    expect(summary.filter((r) => r.text === 'Included Services & Terms of Agreement').length).toBeGreaterThan(1);
    expect(body().filter((r) => r.page >= first && (r.y > BOTTOM || r.right > PAGE_W - MARGIN + 1)).map((r) => r.text)).toEqual([]);
  });
});

describe('review L8: the custom cancellation once', () => {
  it('under Booking conditions only, not again under Terms', () => {
    const snap = buildClientQuoteSnapshot({ ...gala, cancellationPolicy: 'custom', cancellationTerms: 'Full refund until March 1.' }, 'en');
    expect(snap.conditions?.[0]).toEqual({ label: 'Cancellation', value: 'Full refund until March 1.' });
    expect(snap.terms ?? null).toBeNull();
  });

  it('the band’s special terms stay; text left from another policy stays too', () => {
    expect(buildClientQuoteSnapshot({ ...gala, cancellationPolicy: 'custom', cancellationTerms: 'Full refund until March 1.', specialTerms: 'Load-in by 5 pm.' }, 'en').terms).toBe('Load-in by 5 pm.');
    expect(buildClientQuoteSnapshot({ ...gala, cancellationPolicy: 'strict', cancellationTerms: 'Old words.' }, 'en').terms).toBe('Old words.');
  });
});

describe('review L7: the conditions bump a version only when they changed', () => {
  const usual = { ...gala, cancellationPolicy: 'moderate', paymentMethods: ['bank_transfer'], accommodationMode: 'included' } as Partial<Quote>;
  const strict = { ...usual, cancellationPolicy: 'strict' } as Partial<Quote>;
  const T0 = '2026-12-10T10:00:00.000Z';
  const prevLink = (key: string | null, sig: string | null, quoteUpdatedAt: string = T0) =>
    vi.mocked(supabase.from).mockImplementation(((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: table === 'quotes' ? { updated_at: quoteUpdatedAt } : { key, sig, version_at: T0 },
            error: null,
          }),
        }),
      }),
    })) as never);
  const published = async (q: Partial<Quote>) => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: [{ token: 't', status: 'sent', version: 3, revoked: false }], error: null } as never);
    await publishQuoteLink(String(q.id), buildClientQuoteSnapshot(q, 'en'), 'en', null, 't', 3);
    const calls = vi.mocked(supabase.rpc).mock.calls;
    return (calls[calls.length - 1][1] as { p_snapshot: { contentKey: string } }).p_snapshot;
  };
  beforeEach(() => {
    vi.mocked(supabase.from).mockReset();
    vi.mocked(supabase.rpc).mockReset();
  });

  it('the key without them is the key as before #127', () => {
    expect(buildClientQuoteSnapshot(strict, 'en').keyBase).toBe(buildClientQuoteSnapshot(usual, 'en').contentKey);
    expect(buildClientQuoteSnapshot(strict, 'en').contentKey).not.toBe(buildClientQuoteSnapshot(usual, 'en').contentKey);
  });

  it('a quote published before #127, published again unedited: the same key (no new version)', async () => {
    const old = buildClientQuoteSnapshot(usual, 'en').contentKey!;
    prevLink(old, null);
    expect((await published(strict)).contentKey).toBe(old);
  });

  it('review 3 M-B: a pre-#127 link keeps its key after a send bumped quotes.updated_at (nothing edited)', async () => {
    // A send or outcome bumps quotes.updated_at (triggers 002 + 242): it is later than version_at.
    const old = buildClientQuoteSnapshot(usual, 'en').contentKey!;
    prevLink(old, null, '2026-12-11T09:00:00.000Z');
    expect((await published(strict)).contentKey).toBe(old);
    // and it does not read the quote's updated_at at all
    expect(vi.mocked(supabase.from).mock.calls.map((c) => c[0])).toEqual(['quote_links']);
  });

  it('published since with these conditions, unedited: the same key again', async () => {
    const snap = buildClientQuoteSnapshot(strict, 'en');
    prevLink(snap.keyBase!, snap.conditionsSig!);
    expect((await published(strict)).contentKey).toBe(snap.keyBase);
    prevLink(snap.contentKey!, snap.conditionsSig!);
    expect((await published(strict)).contentKey).toBe(snap.contentKey);
  });

  it('the conditions changed since the last publish: a new key', async () => {
    const before = buildClientQuoteSnapshot(strict, 'en');
    prevLink(before.keyBase!, before.conditionsSig!);
    const flexible = { ...usual, cancellationPolicy: 'flexible' } as Partial<Quote>;
    expect((await published(flexible)).contentKey).toBe(buildClientQuoteSnapshot(flexible, 'en').contentKey);
  });

  it('the usual conditions: nothing to read', async () => {
    await published(usual);
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
