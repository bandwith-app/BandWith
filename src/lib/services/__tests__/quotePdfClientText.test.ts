/**
 * Partner feedback 12-02 on the quote PDF (#2, #5):
 * - a line item read "1pc band · Includes 2 sets … · admin": the musician's
 *   band role printed as their instrument;
 * - "1 musicians", "1pc band";
 * - the details ran on as one "a · b · c" chain;
 * - text must never leave the page (the partner saw the right column cut).
 *
 * Why it escaped: the PDF tests used a quote with no musicians (so no
 * instruments, no role) and never checked where text ends on the page; the
 * fake canvas ignored fillText's maxWidth.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import { clientQuoteItems } from '../quoteLinks';
import type { Quote } from '@/app/data/quotes';
import { clientInstrument, clientInstruments, isSystemLabel, lineupName } from '@/lib/clientText';

const PAGE_W = 1654;
const MARGIN = 130;
/** Every run: its text, and where it starts and ends on the page (canvas px). */
let runs: { text: string; left: number; right: number; page: number }[] = [];
let pages = 0;
const CHAR_W = 11; // a wide fake font: long strings must be narrowed, never run off

const fakeCtx = () => {
  const page = ++pages;
  const ctx: Record<string, unknown> = {
    font: '10px sans-serif',
    fillStyle: '#000000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: (s: string) => ({ width: String(s).length * CHAR_W }),
    fillText: (s: string, x: number, _y: number, maxWidth?: number) => {
      const natural = String(s).length * CHAR_W;
      const w = maxWidth !== undefined ? Math.min(natural, maxWidth) : natural;
      const align = String(ctx.textAlign);
      const left = align === 'right' || align === 'end' ? x - w : align === 'center' ? x - w / 2 : x;
      runs.push({ text: String(s), left, right: left + w, page });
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

/** The partner's quote: Gli Sprucidi, one musician whose "instrument" was their role. */
const partnerQuote: Partial<Quote> = {
  quoteNumber: 'BW-2026-0006',
  clientName: 'Pinuccio',
  eventName: 'Wedding - Pinuccio',
  eventDate: '2026-12-09',
  eventTimeStart: '20:00',
  eventTimeEnd: '23:30',
  guestCount: 200,
  musicians: [{ id: 'a', name: 'Antonio', instrument: 'admin', fee: 250, isExternal: false, isAvailable: true }],
  numberOfSets: 2,
  setDuration: 60,
  baseFee: 250,
  subtotal: 250,
  vatRate: 21,
  depositPercentage: 30,
  productionTier: 'standard',
  soundIncluded: true,
  currency: 'EUR',
  createdAt: '2026-12-02T10:00:00Z',
  validityDays: 30,
};
const it_: BandPricingSettings = { ...DEFAULT_BAND_PRICING, country: 'IT', currency: 'EUR' };
const all = () => runs.map((r) => r.text).join(' | ');

describe('client-facing text: no app roles (#5)', () => {
  it('the quote PDF never prints a band role as an instrument', async () => {
    await generateQuotePdf(partnerQuote, 'Gli Sprucidi', it_, 'en');
    expect(all()).not.toMatch(/\badmin\b/i);
    for (const role of ['owner', 'member', 'Member']) {
      runs = [];
      await generateQuotePdf({ ...partnerQuote, musicians: [{ ...partnerQuote.musicians![0], instrument: role }] }, 'Gli Sprucidi', it_, 'en');
      expect(all(), role).not.toMatch(new RegExp(`\\b${role}\\b`));
    }
  });

  it('keeps real instruments, drops the role part of "Guitar · admin"', async () => {
    const q = {
      ...partnerQuote,
      musicians: [
        { id: 'a', name: 'Antonio', instrument: 'Guitar · admin', fee: 250, isExternal: false, isAvailable: true },
        { id: 'b', name: 'Lia', instrument: 'Vocals', fee: 250, isExternal: false, isAvailable: true },
      ],
    };
    await generateQuotePdf(q, 'Gli Sprucidi', it_, 'en');
    expect(all()).toContain('Guitar, Vocals');
    expect(all()).not.toMatch(/\badmin\b/i);
  });

  it('the helpers', () => {
    expect(isSystemLabel('admin')).toBe(true);
    expect(isSystemLabel(' Member ')).toBe(true);
    expect(isSystemLabel('Drums')).toBe(false);
    expect(clientInstrument('admin')).toBe('');
    expect(clientInstrument('Bass · Band leader')).toBe('Bass · Band leader');
    expect(clientInstruments([{ instrument: 'admin' }, { instrument: 'Sax' }, { instrument: 'sax' }])).toEqual(['Sax']);
  });
});

describe('wording (#2)', () => {
  it('one musician reads "Solo", never "1 musicians" or "1pc band"', async () => {
    await generateQuotePdf(partnerQuote, 'Gli Sprucidi', it_, 'en');
    expect(all()).not.toMatch(/\b1 musicians\b|\b1pc\b/);
    expect(all()).toContain('Solo');
  });

  it('lineup names', () => {
    expect([1, 2, 3, 5].map((n) => lineupName(n, 'en'))).toEqual(['Solo', 'Duo', 'Trio', '5-piece band']);
  });

  it('details are labelled lines, not a "·" chain mixing template and data', async () => {
    await generateQuotePdf(partnerQuote, 'Gli Sprucidi', it_, 'en');
    const texts = runs.map((r) => r.text);
    expect(texts).toContain('LINEUP');
    expect(texts).toContain('SETS');
    expect(texts).toContain('2 sets of 60 minutes, or equivalent');
    expect(texts).toContain('INCLUDES');
    expect(texts).toContain('Sound equipment up to 200 guests');
    expect(texts.some((t) => /Includes 2 sets.*·/.test(t))).toBe(false);
  });

  it('the client page uses the same words', () => {
    const items = clientQuoteItems(partnerQuote, 'en');
    expect(items[0].detail).toBe('Solo');
    expect(JSON.stringify(items)).not.toMatch(/\badmin\b|1pc/);
  });
});

describe('nothing leaves the page (#2)', () => {
  const longQuote: Partial<Quote> = {
    ...partnerQuote,
    clientName: 'Pinuccio Bartolomeo Alessandrini-Montecatini della Gherardesca',
    eventName: 'Wedding of Pinuccio and Mariangela at the Grand Hotel Villa Serbelloni',
    venueName: 'Grand Hotel Villa Serbelloni, Bellagio, Lake Como',
    venueAddress: 'Via Roma 1, 22021 Bellagio CO, Italy — park in the lower lot, load in through the service gate',
    clientNotes: 'https://example.com/a-very-long-link-without-spaces-that-a-client-pasted-into-the-notes-field-of-the-quote',
    customItems: [
      {
        name: 'Ceremony string quartet with a programme chosen with the couple',
        description: 'Supercalifragilisticexpialidocious-length-description-without-any-spaces-at-all-to-wrap-on',
        price: 900,
        quantity: 2,
      },
    ] as Quote['customItems'],
  };

  const expectInside = () => {
    expect(runs.length).toBeGreaterThan(20);
    const out = runs.filter((r) => r.left < MARGIN - 1 || r.right > PAGE_W - MARGIN + 1);
    expect(out.map((r) => `${r.text} [${Math.round(r.left)}–${Math.round(r.right)}]`)).toEqual([]);
  };

  it('a quote with long names, a long address and an unbreakable link', async () => {
    await generateQuotePdf(longQuote, 'The Extraordinarily Long Named Wedding Band of Lake Como', it_, 'en');
    expectInside();
  });

  it.each(['it', 'de', 'fr', 'es', 'pt'] as const)('%s: translations longer than the English stay inside', async (lang) => {
    await generateQuotePdf(longQuote, 'Gli Sprucidi', it_, lang);
    expectInside();
  });

  it('the proposal summary page (package options) too', async () => {
    const opt = (n: number) => ({
      id: `o${n}`,
      label: `Option ${n} with an extremely long package name`,
      musiciansCount: n + 1,
      instrumentsSummary: 'Lead vocals, electric guitar, bass guitar, drums, keyboards, saxophone · admin',
      grossFee: 2000 + n * 500,
      discountPercent: 0,
      discountAmount: 0,
      netSubtotal: 2000 + n * 500,
      vatRate: 21,
      vatAmount: 0,
      totalWithVat: 2420 + n * 600,
      depositPercentage: 30,
      depositAmount: 700,
    });
    await generateQuotePdf(
      {
        ...longQuote,
        includeProposalSummary: true,
        quoteOptions: [opt(1), opt(2), opt(3)] as unknown as Quote['quoteOptions'],
        paymentTermsText: 'Thirty percent deposit upon signing this agreement, the remaining seventy percent balance due no later than seven days before the event date, by bank transfer only.',
      },
      'Gli Sprucidi',
      it_,
      'en',
    );
    expectInside();
    expect(all()).not.toMatch(/\badmin\b/i);
  });
});

describe('options: the client chooses on the quote page (point 8, 245)', () => {
  const opt = (n: number, label: string) => ({
    id: `opt-${n}`,
    name: label,
    label,
    lineupLabel: `${n + 3} Musicians`,
    musiciansCount: n + 3,
    instrumentsSummary: 'Vocals, guitar, bass, drums',
    instrumentsDetail: 'Vocals, guitar, bass, drums',
    grossFee: 3000 + n * 600,
    discountPercent: 0,
    discountAmount: 0,
    netSubtotal: 3000 + n * 600,
    vatRate: 0,
    vatAmount: 0,
    totalWithVat: 3000 + n * 600,
    depositPercentage: 30,
    depositAmount: 900,
  });
  const offered = { ...partnerQuote, includeProposalSummary: true, quoteOptions: [opt(1, 'Quartet'), opt(3, 'Six-piece')] as unknown as Quote['quoteOptions'] };

  it('the comparison page says where to choose, with no link in the PDF (176)', async () => {
    await generateQuotePdf(offered, 'Gli Sprucidi', it_, 'en');
    const text = all();
    expect(text).toMatch(/To choose, open the quote page Gli Sprucidi sent you/);
    expect(text).not.toMatch(/quote\.html|\?t=/);
  });

  it('once the client chose, the PDF is that option: its lineup, no comparison page', async () => {
    await generateQuotePdf({ ...offered, includeProposalSummary: false, acceptedOptionId: 'opt-3', status: 'ACCEPTED' }, 'Gli Sprucidi', it_, 'en');
    const text = all();
    expect(text).toContain('6-piece band');
    expect(text).not.toMatch(/Event Proposal Summary|To choose/);
  });
});
