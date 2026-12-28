/** Second walk, F1: the quote's PDF asked again for a deposit, or everything, already paid. F7: a last page with only the signature. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ gig: vi.fn(), state: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));
vi.mock('../quoteLinks', async (orig) => ({ ...(await orig<typeof import('../quoteLinks')>()), getBalanceGig: h.gig, getQuoteLinkState: h.state }));

import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import type { Quote } from '@/app/data/quotes';
import type { Locale } from '@/lib/i18n';
import { recordPdfText } from './pdfText';

const pdf = recordPdfText();
const us: BandPricingSettings = {
  ...DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', signer_name: 'Paula Reyes', contact_email: 'hello@velvetstatic.example',
  bank_account_holder: 'Velvet Static LLC', bank_account_number: '000123456789', bank_routing_number: '110000000', stripe_payment_link: 'https://buy.stripe.com/test_demo',
};
const dana: Partial<Quote> = {
  id: '6d1f1c6e-0000-4000-8000-000000000001', status: 'ACCEPTED', quoteNumber: 'Q-2026-0044', clientName: 'Dana Whitfield', eventName: 'Whitfield anniversary', eventDate: '2027-03-06',
  venueName: 'Glenwood Manor', createdAt: '2026-12-20T15:00:00Z', validityDays: 30, currency: 'USD',
  baseFee: 2750.55, subtotal: 2750.55, discountType: 'percentage', discountValue: 10, vatRate: 8.875, depositPercentage: 30, productionTier: 'none' as Quote['productionTier'], soundIncluded: true,
};
const gigRow = (more: object = {}) => ({ id: 'g-1', status: 'confirmed', currency: 'USD', fee: 2695.19, deposit_amount: 808.56, deposit_paid: false, payment_status: 'pending', paid_amount: null, paid_later_amount: null, kept_amount: null, internal_notes: null, ...more });
const has = (gig: object | null, link: object | null = null) => {
  h.gig.mockResolvedValue({ data: gig, error: null });
  h.state.mockResolvedValue({ data: { link: { status: 'accepted', responded_at: '2026-12-21T15:00:00Z', balance_sent: null, ...link }, activity: [] }, error: null });
};
const make = async (opts: Parameters<typeof generateQuotePdf>[4] = {}, lang: Locale = 'en', quote = dana) => {
  await generateQuotePdf(quote, 'Velvet Static', us, lang, opts);
  return pdf.texts();
};
const ASKS = [/How to pay/, /Scan to pay/, /000123456789/, /buy\.stripe/, /to confirm the date/, /^To accept/];

beforeEach(() => has(gigRow()));

describe('F1: what came in, on the quote’s PDF', () => {
  it('the deposit received ($700 of $808.56): what is left, how to pay that, and nothing about confirming the date', async () => {
    has(gigRow({ deposit_paid: true, deposit_amount: 700 }), { deposit_received_amount: 700 });
    const t = await make();
    expect(t).toContain('$2,695.19');
    expect(t).toContain('−$700');
    expect(t.filter((x) => x === 'Balance $1,995.19')).toHaveLength(2);
    expect(t).toContain('How to pay the balance');
    expect(t).toContain('Q-2026-0044 · Balance');
    expect(t).toContain('Closer to the date');
    expect(t).toEqual(expect.arrayContaining(['Accepted', 'Dec 21, 2026']));
    expect(t.join('|')).not.toMatch(/808\.56|1,886\.63|to confirm the date|How to pay the deposit|To accept, open/);
  });

  it('a balance was asked: by its date, with its other payments, only with the ways it was asked with', async () => {
    has(gigRow({ deposit_paid: true, deposit_amount: 700 }), {
      deposit_received_amount: 700, balance_sent_at: '2027-01-10T15:00:00Z',
      balance_sent: { v: 1, currency: 'USD', total: 2695.19, received: [], other: 200.5, amount: 1794.69, amountLabel: '$1,794.69', dueDate: '2027-03-01', reference: '', bank: [{ label: 'Account', value: '1' }], stripeUrl: null, cash: null, note: null },
    });
    const t = await make();
    expect(t).toContain('Balance $1,794.69');
    expect(t).toContain('−$200.50');
    expect(t).toContain('By Mar 1, 2027');
    expect(t).toContain('000123456789');
    expect(t.join('|')).not.toMatch(/buy\.stripe|Scan to pay/);
  });

  it('paid in full: it says so, with no bank details, link or code; the same when the gig alone was marked paid', async () => {
    for (const [gig, link] of [
      [gigRow({ deposit_paid: true, deposit_amount: 700, payment_status: 'paid', paid_amount: 2695.19 }), { deposit_received_amount: 700 }],
      [gigRow({ payment_status: 'paid', paid_amount: 2695.19 }), null],
      [null, { balance_paid_at: '2026-12-28T12:00:00Z' }],
    ] as const) {
      has(gig, link);
      const t = (await make()).slice();
      expect(t).toContain('Paid in full');
      expect(t.join('|')).toContain('Balance|$0');
      for (const ask of ASKS) expect(t.join('|')).not.toMatch(ask);
    }
  });

  it('called off, or paid at a lower price nobody explained: nothing is asked', async () => {
    for (const gig of [gigRow({ status: 'cancelled', deposit_paid: true }), gigRow({ fee: 2000, payment_status: 'paid', paid_amount: 2000 })]) {
      has(gig);
      const t = (await make()).join('|');
      for (const ask of ASKS) expect(t).not.toMatch(ask);
      expect(t).not.toContain('Paid in full');
    }
  });

  it('nothing in yet: the deposit is asked as before, on a quote they said yes to', async () => {
    const t = await make();
    expect(t).toEqual(expect.arrayContaining(['Accepted', 'Deposit $808.56', 'How to pay the deposit', 'Balance $1,886.63']));
    expect(t.join('|')).not.toContain('To accept, open');
  });

  it('asked about a change: there is a yes to give, and the deposit stays received', async () => {
    has(gigRow({ deposit_paid: true, deposit_amount: 700 }), { deposit_received_amount: 700 });
    const t = await make({ asking: true });
    expect(t).toEqual(expect.arrayContaining(['Accept', 'Deposit received', 'Balance $1,995.19']));
    expect(t.join('|')).toContain('To accept, open');
  });

  it('not read: no PDF, never one that may ask twice. A quote nobody accepted reads nothing', async () => {
    h.gig.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(make()).rejects.toThrow('offline');
    h.gig.mockClear();
    expect(await make({}, 'en', { ...dana, status: 'SENT' })).toContain('How to pay the deposit');
    expect(h.gig).not.toHaveBeenCalled();
  });
});

describe('F7: no page for a line or two', () => {
  const more = (n: number) => ({ ...dana, status: 'SENT' as const, customItems: Array.from({ length: n }, (_, i) => ({ name: `Extra ${i + 1}`, price: 100, quantity: 1 })) as Quote['customItems'], cancellationPolicy: 'moderate' as const });
  it('from a short quote to a long one, the last page is the only one or has something to read', async () => {
    const seen = new Set<number>();
    for (let n = 0; n < 22; n++) {
      await generateQuotePdf(more(n), 'Velvet Static', us, 'en');
      const runs = pdf.runs();
      const last = Math.max(...runs.map((r) => r.page));
      const count = Number(/of (\d+)$/.exec(runs.filter((r) => /^Page \d+ of/.test(r.text)).slice(-1)[0].text)![1]);
      seen.add(count);
      const body = runs.filter((r) => r.page === last && r.y > 190 && r.y < 2339 - 160);
      if (count > 1) {
        expect(body.length, `${n} extras`).toBeGreaterThan(5);
        const signer = body.find((r) => r.text === 'Paula Reyes')!;
        expect(body.some((r) => r.text === 'TERMS' && r.y < signer.y), `${n} extras: the terms with the signature`).toBe(true);
      }
      // Nothing runs into the footer.
      expect(Math.max(...body.map((r) => r.y)), `${n} extras`).toBeLessThan(2339 - 150);
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });
});
