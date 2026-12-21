/**
 * 12-20 #155: Home's quote figures never add currencies together. The values are
 * in the band's currency; the other currencies are listed apart.
 */
import { describe, expect, it } from 'vitest';
import { acceptedQuoteTotals, homeQuoteStats, isPipelineQuote, quotePipeline } from './quotePipeline';

const QUOTES = [
  { status: 'accepted', total: 3600, currency: 'USD', validUntil: null },
  { status: 'accepted', total: 2000, currency: 'EUR', validUntil: null },
  { status: 'accepted', total: 800, currency: 'GBP', validUntil: null },
  { status: 'draft', total: 1900, currency: 'USD', validUntil: null },
  { status: 'sent', total: 1000, currency: 'EUR', validUntil: '2999-01-01' },
];

describe('#155: Home quote figures, one total per currency', () => {
  it('accepted revenue counts the band currency only, the others listed apart', () => {
    const s = homeQuoteStats({ currency: 'USD', quotes: QUOTES });
    expect(s.acceptedRevenue).toBe(3600);
    expect(s.acceptedQuotes).toBe(3);
    expect(s.accepted).toEqual([
      { currency: 'USD', count: 1, total: 3600 },
      { currency: 'EUR', count: 1, total: 2000 },
      { currency: 'GBP', count: 1, total: 800 },
    ]);
    expect(s.totalPipeline).toBe(1900);
    expect(s.pendingQuotes).toBe(2);
  });

  it('before the quotes load: the server stats only when they are in the band currency', () => {
    const stats = { totalPipeline: 5000, acceptedRevenue: 7000, acceptedQuotes: 2, currency: 'EUR' };
    const inEuros = homeQuoteStats({ currency: 'EUR', quotesLoading: true, quotes: QUOTES, stats });
    expect(inEuros.acceptedRevenue).toBe(7000);
    const inDollars = homeQuoteStats({ currency: 'USD', quotesLoading: true, quotes: QUOTES, stats });
    expect(inDollars.acceptedRevenue).toBe(0);
    expect(inDollars.totalPipeline).toBe(0);
  });

  it('the calendar holds add up only the fees in the band currency', () => {
    const s = homeQuoteStats({
      currency: 'USD',
      quoteEvents: [
        { fee: 1500, currency: 'USD' },
        { fee: 900, currency: 'eur' },
        { fee: 400, currency: null },
      ],
    });
    expect(s.pendingQuotes).toBe(3);
    expect(s.totalPipeline).toBe(1900);
  });

  it('acceptedQuoteTotals: a quote with no currency is in the band currency', () => {
    expect(
      acceptedQuoteTotals([{ status: 'accepted', total: 500, currency: null }, { status: 'accepted', total: 250, currency: 'usd' }], { firstCurrency: 'USD' }),
    ).toEqual([{ currency: 'USD', count: 2, total: 750 }]);
  });
});

describe('review H2: stale quotes are not pipeline', () => {
  const today = '2026-12-21';
  it('a quote whose gig date is past is out (Home’s old rule was date >= today)', () => {
    expect(isPipelineQuote({ status: 'sent', event_date: '2026-11-21', valid_until: '2999-01-01' }, today)).toBe(false);
    expect(isPipelineQuote({ status: 'draft', eventDate: '2026-12-20' }, today)).toBe(false);
    // Today, a later day, and no date yet (a copy waiting for its date) stay in.
    expect(isPipelineQuote({ status: 'draft', eventDate: '2026-12-21' }, today)).toBe(true);
    expect(isPipelineQuote({ status: 'sent', event_date: '2027-02-14T20:00:00Z', valid_until: '2999-01-01' }, today)).toBe(true);
    expect(isPipelineQuote({ status: 'draft', eventDate: null }, today)).toBe(true);
  });

  it('a draft past its valid-until date is out', () => {
    expect(isPipelineQuote({ status: 'draft', validUntil: '2026-10-01' }, today)).toBe(false);
    expect(isPipelineQuote({ status: 'draft', valid_until: '2026-12-21' }, today)).toBe(true);
  });

  it('the totals leave them out', () => {
    const rows = quotePipeline(
      [
        { status: 'draft', total: 1900, currency: 'USD', event_date: '2026-11-21' },
        { status: 'draft', total: 700, currency: 'USD', valid_until: '2026-09-01' },
        { status: 'negotiating', total: 4700, currency: 'USD', event_date: '2026-12-31', valid_until: '2999-01-01' },
      ],
      { firstCurrency: 'USD', today },
    );
    expect(rows).toEqual([{ currency: 'USD', count: 1, total: 4700 }]);
  });
});
