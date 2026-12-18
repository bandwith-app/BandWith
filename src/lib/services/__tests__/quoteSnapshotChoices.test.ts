/**
 * Point 8 (owner, 12-15: "choice = acceptance"): a quote with options
 * publishes each option as a choice the client can accept on the page
 * (migration 245 copies the chosen one onto the final version). The
 * choice's numbers are the ones the server gives the quote: the subtotal is
 * the option's all-in fee, the lineup row moves by the difference.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));

import { buildClientQuoteSnapshot } from '../quoteLinks';
import type { Quote, QuotePackageOption } from '@/app/data/quotes';

const opt = (id: string, name: string, musicians: number, gross: number, pct: number): QuotePackageOption => {
  const disc = Math.round(gross * pct) / 100;
  const net = gross - disc;
  const vat = Math.round(net * 10) / 100;
  return {
    id, name, label: name, lineupLabel: `${musicians} Musicians`, musiciansCount: musicians,
    instrumentsSummary: '', instrumentsDetail: '', instrumentsText: '', setsCount: 3, setDurationMinutes: 45,
    grossFee: gross, discountPercent: pct, discountAmount: disc, netSubtotal: net, vatRate: 10, vatAmount: vat,
    totalWithVat: net + vat, depositPercentage: 30, depositAmount: Math.round((net + vat) * 30) / 100,
  };
};

const quote: Partial<Quote> = {
  quoteNumber: 'Q-2026-0042',
  clientName: 'Emma Carter',
  clientEmail: 'emma.carter@example.com',
  eventName: 'Rooftop wedding',
  eventDate: '2027-06-12',
  currency: 'USD',
  baseFee: 3400,
  travelFee: 200,
  travelIncluded: false,
  subtotal: 3600,
  vatRate: 10,
  depositPercentage: 30,
  productionTier: 'none',
  includeProposalSummary: true,
  quoteOptions: [opt('opt-1', '4pc Lineup', 4, 3000, 0), opt('opt-2', '6pc Lineup', 6, 4200, 10)],
};

describe('options the client can choose (point 8)', () => {
  // Codex rev 2 #7: the page keeps every option of the package, as the PDF
  // does. Dropping one with no price left a lone option, so the page showed
  // the base quote alone; such a package is not sent at all instead
  // (unpricedProposalOption) and the server refuses accepting it (264).
  it('an option with no price stays on the page: the package never turns into the base quote', () => {
    const zero = { ...opt('opt-3', '8pc Lineup', 8, 0, 0) };
    const snap = buildClientQuoteSnapshot({ ...quote, quoteOptions: [quote.quoteOptions![0], zero] }, 'en', {});
    expect(snap.options?.map((o) => o.id)).toEqual(['opt-1', 'opt-3']);
  });

  // Codex r4 #4: rates finer than the quote keeps (deposit 33.333%, tax
  // 8.3125%, discount 12.345%) are priced as they will be stored, so the
  // server's own computation matches the page and the client can accept.
  it('prices an option with the rates as the quote keeps them', () => {
    const fine = { ...opt('opt-2', '6pc Lineup', 6, 4158, 12.345), vatRate: 8.3125, depositPercentage: 33.333 };
    const c = buildClientQuoteSnapshot({ ...quote, quoteOptions: [quote.quoteOptions![0], fine] }, 'en', {}).options![1].choice!;
    // 4158 less 12.35% = 3644.49; tax 8.313% = 302.97; total 3947.46; deposit 33.33% = 1315.69.
    expect(c.discount).toBe(513.51);
    expect(c.vat).toBe(302.97);
    expect(c.total).toBe(3947.46);
    expect(c.deposit).toMatchObject({ percent: 33.33, amount: 1315.69 });
  });

  it('each option carries its id and what accepting it means', () => {
    const snap = buildClientQuoteSnapshot(quote, 'en', {});
    expect(snap.options?.map((o) => o.id)).toEqual(['opt-1', 'opt-2']);
    const b = snap.options![1].choice!;
    expect(b.subtotal).toBe(4200);
    expect(b.discount).toBe(420);
    expect(b.net).toBe(3780);
    expect(b.vat).toBe(378);
    expect(b.total).toBe(4158);
    expect(b.totalLabel).toBe('$4,158');
    expect(b.deposit).toMatchObject({ percent: 30, amount: 1247.4 });
    expect(b.lineup).toMatch(/6/);
  });

  // Codex audit 12-17 (02 #3), with migration 261: the option says which stored
  // numbers it was made from, so the server accepts it only while they are the same.
  it('each option carries the stored numbers it was made from', () => {
    const snap = buildClientQuoteSnapshot(quote, 'en', {});
    expect(snap.options![1].src).toEqual({ grossFee: 4200, discountPercent: 10, vatRate: 10, depositPercentage: 30 });
    expect(snap.options![0].src).toEqual({ grossFee: 3000, discountPercent: 0, vatRate: 10, depositPercentage: 30 });
    const noDeposit = { ...quote, quoteOptions: quote.quoteOptions!.map((o) => ({ ...o, depositPercentage: undefined })) } as unknown as Partial<Quote>;
    expect(buildClientQuoteSnapshot(noDeposit, 'en', {}).options![1].src).toEqual({ grossFee: 4200, discountPercent: 10, vatRate: 10 });
  });

  it('the lineup row moves by the difference, the extras stay (as the server does)', () => {
    const b = buildClientQuoteSnapshot(quote, 'en', {}).options![1].choice!;
    expect(b.items[0].amount).toBe(4000);
    expect(b.items.slice(1).map((i) => i.amount)).toEqual([200]);
    expect(b.items.reduce((s, i) => s + (i.amount ?? 0), 0)).toBe(b.subtotal);
  });

  // Codex loop r3 #1: a changed deposit at the same total is a new version (the open page is behind).
  it('an option whose deposit changed is a new version, even at the same total', () => {
    const before = buildClientQuoteSnapshot({ ...quote, quoteOptions: [quote.quoteOptions![0], { ...quote.quoteOptions![1], depositPercentage: 0 }] }, 'en', {});
    const after = buildClientQuoteSnapshot(quote, 'en', {});
    expect(after.options![1].total).toBe(before.options![1].total);
    expect(after.contentKey).not.toBe(before.contentKey);
    expect(after.options![1]).not.toHaveProperty('terms');
  });

  // Codex r7 #9: a quote shared straight from the wizard (rates not yet stored) shows the rates as kept, like its PDF.
  it('the base quote shows its tax and discount rates as stored', () => {
    const snap = buildClientQuoteSnapshot({ ...quote, quoteOptions: [], includeProposalSummary: false, vatExempt: false, reverseCharge: false,
      vatRate: 8.3125, discountType: 'percentage', discountValue: 12.345 }, 'en', { country: 'US' });
    expect(snap.vatLabel).toMatch(/8\.313%/);
    expect(snap.vatLabel).not.toMatch(/8\.3125/);
    expect(snap.discountNote).toMatch(/12\.35%/);
  });

  // Codex r9 #5: the page carries the quote's effective tax rate (264 compares it on every acceptance without a
  // choice; a taxed page with options from before 245 is repaired by publishing it again), in the content key too.
  it('carries the effective tax rate, 0 when exempt or reverse charge', () => {
    const base = { ...quote, quoteOptions: [], includeProposalSummary: false, vatExempt: false, reverseCharge: false };
    expect(buildClientQuoteSnapshot({ ...base, vatRate: 8.875 }, 'en', { country: 'US' }).vatRate).toBe(8.875);
    expect(buildClientQuoteSnapshot({ ...base, vatRate: 8.3125 }, 'en', { country: 'US' }).vatRate).toBe(8.313);
    expect(buildClientQuoteSnapshot({ ...base, vatRate: 10, vatExempt: true }, 'en', { country: 'US' }).vatRate).toBe(0);
    expect(buildClientQuoteSnapshot({ ...base, vatRate: 10, reverseCharge: true }, 'en', { country: 'US' }).vatRate).toBe(0);
    expect(buildClientQuoteSnapshot({ ...quote, vatRate: 10 }, 'en', { country: 'US' }).vatRate).toBe(10);
    // Both taxes round alike on a $30 fee, the key still tells them apart.
    const tiny = { ...base, baseFee: 30, travelFee: 0, subtotal: 30 };
    expect(buildClientQuoteSnapshot({ ...tiny, vatRate: 0.01 }, 'en', { country: 'US' }).contentKey)
      .not.toBe(buildClientQuoteSnapshot({ ...tiny, vatRate: 0.012 }, 'en', { country: 'US' }).contentKey);
  });

  // Run-4 #6: 10% and 10.01% can round to one discount on a small fee; still a new version.
  it('an option whose discount rate changed is a new version, even at the same amounts', () => {
    const small = (pct: number) => ({ ...opt('opt-2', '6pc Lineup', 6, 33, 0), discountPercent: pct, vatRate: 0 });
    const a = buildClientQuoteSnapshot({ ...quote, quoteOptions: [quote.quoteOptions![0], small(10)] }, 'en', {});
    const b = buildClientQuoteSnapshot({ ...quote, quoteOptions: [quote.quoteOptions![0], small(10.01)] }, 'en', {});
    expect(b.options![1].choice!.total).toBe(a.options![1].choice!.total);
    expect(b.contentKey).not.toBe(a.contentKey);
  });

  // Codex loop r3 #2: an option saved with amounts from an unrounded rate shows one price everywhere.
  it('an older option shows the price the quote will keep, on the card and in its choice', () => {
    const old = { ...opt('opt-2', '6pc Lineup', 6, 10000, 0), discountPercent: 12.345, vatRate: 0, discountAmount: 1234.5, netSubtotal: 8765.5, vatAmount: 0, totalWithVat: 8765.5 };
    const o = buildClientQuoteSnapshot({ ...quote, quoteOptions: [quote.quoteOptions![0], old] }, 'en', {}).options![1];
    expect(o.total).toBe(8765);
    expect(o.choice!.total).toBe(8765);
  });

  it('the choices are in the client language', () => {
    const b = buildClientQuoteSnapshot(quote, 'it', {}).options![1].choice!;
    expect(b.discountNote).toBeTruthy();
    expect(b.totalLabel).toMatch(/4\.?158/);
  });

  it('adding the choices is not a new version for the client (same contentKey as the plain options)', () => {
    const withChoices = buildClientQuoteSnapshot(quote, 'en', {});
    const noIds = buildClientQuoteSnapshot({ ...quote, quoteOptions: quote.quoteOptions!.map((o) => ({ ...o, id: '' })) }, 'en', {});
    expect(noIds.options?.[0]).not.toHaveProperty('choice');
    expect(withChoices.contentKey).toBe(noIds.contentKey);
  });

  it('options without their own ids (two with one id) are not offered as choices', () => {
    const snap = buildClientQuoteSnapshot({ ...quote, quoteOptions: quote.quoteOptions!.map((o) => ({ ...o, id: 'same' })) }, 'en', {});
    expect(snap.options?.some((o) => 'choice' in o)).toBe(false);
  });

  it('no options offered: nothing to choose', () => {
    expect(buildClientQuoteSnapshot({ ...quote, includeProposalSummary: false }, 'en', {}).options).toBeUndefined();
  });
});
