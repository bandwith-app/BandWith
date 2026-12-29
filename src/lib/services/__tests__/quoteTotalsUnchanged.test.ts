/** Second walk: twenty made-up quotes. Every total, tax, discount, deposit and balance on the client's page and in the PDF is what it was before the round's fixes (`quoteTotals.json`, written by the code of before). */
import { describe, it, expect, vi } from 'vitest';
import before from './quoteTotals.json';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), storage: { from: vi.fn() } } }));

import { generateQuotePdf } from '../quotePdf';
import { DEFAULT_BAND_PRICING, type BandPricingSettings } from '../pricing';
import { buildClientQuoteSnapshot } from '../quoteLinks';
import { quoteContractTerms } from '@/lib/contractForm';
import type { Quote } from '@/app/data/quotes';
import { recordPdfText } from './pdfText';

const pdf = recordPdfText();
const settings = (currency: string): BandPricingSettings => ({ ...DEFAULT_BAND_PRICING, country: currency === 'USD' ? 'US' : 'IT', currency, bank_account_holder: 'Velvet Static', bank_account_number: '000123456789', bank_routing_number: '110000000' });

/** Twenty quotes: odd fees, percentage and fixed discounts, taxes of 0 to 22%, deposits of 0 to 50%, extras, travel. */
const twenty: Quote[] = Array.from({ length: 20 }, (_, i) => {
  const baseFee = [2450.55, 1999.49, 3200, 875.1, 12500.99][i % 5] + i * 13.37;
  const extra = i % 3 === 0 ? 249.95 : 0;
  const travelFee = i % 4 === 1 ? 180.4 : 0;
  const base = Math.round((baseFee) * 100) / 100;
  return {
    id: `q-${i}`, status: 'SENT', quoteNumber: `Q-2026-${100 + i}`, clientName: 'Dana Whitfield', eventName: 'Whitfield anniversary', eventDate: '2027-03-06', venueName: 'Glenwood Manor',
    createdAt: '2026-12-20T15:00:00Z', validityDays: 30, currency: i % 5 === 4 ? 'EUR' : 'USD', baseFee: base, subtotal: Math.round((base + extra + travelFee) * 100) / 100, travelFee, travelIncluded: false,
    customItems: extra ? [{ name: 'Ceremony trio', price: extra, quantity: 1 }] : [],
    discountType: (['none', 'percentage', 'fixed'] as const)[i % 3], discountValue: [0, 7.5, 125.25][i % 3],
    vatRate: [8.875, 0, 22, 6.625][i % 4], vatExempt: i % 7 === 6, depositRequired: i % 6 !== 5, depositPercentage: [30, 25, 50, 33][i % 4], productionTier: 'standard', soundIncluded: true,
  } as unknown as Quote;
});

describe('twenty quotes, before and after', () => {
  it('every sum is the same', async () => {
    const now: Record<string, unknown> = {};
    for (const q of twenty) {
      const s = settings(q.currency!);
      const snap = buildClientQuoteSnapshot(q, 'en', s);
      const from = pdf.runs().length;
      await generateQuotePdf(q, 'Velvet Static', s, 'en');
      const money = [...new Set(pdf.texts().slice(from).filter((t) => /[$€]\d/.test(t)))].sort();
      const c = quoteContractTerms(q);
      now[q.id] = { total: snap.total, totalLabel: snap.totalLabel, vat: snap.vat, discount: snap.discount, deposit: snap.deposit, items: snap.items.map((x) => x.amount), pdf: money, contract: [c.fee, c.deposit] };
    }
    expect(JSON.parse(JSON.stringify(now))).toEqual(before);
  });
});
