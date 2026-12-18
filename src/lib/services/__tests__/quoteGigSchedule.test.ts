/**
 * Re-audit #1 (final audit 12-18): a gig moved on its own in Event Detail
 * leaves its quote on the old date, and 266 answers "stale" to a client page
 * that isn't the gig's. Publishing again must carry the gig's date and times,
 * or the client could never accept. Only what the quote has counts (a quote
 * with no start time got a gig at 8 PM by default), as 266 reads it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

let gigs: Record<string, unknown>[];
let eventsFilter: string | null;
const mockRpc = vi.fn();

const chain = (result: () => { data: unknown; error: null }, onOr?: (f: string) => void) => {
  const c: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'order', 'limit']) c[k] = () => c;
  c.or = (f: string) => {
    onOr?.(f);
    return c;
  };
  c.maybeSingle = async () => result();
  c.then = (ok: (v: unknown) => unknown) => Promise.resolve(result()).then(ok);
  return c;
};

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => mockRpc(fn, args),
    from: (table: string) =>
      table === 'quote_links'
        ? chain(() => ({ data: { quote_id: QUOTE, token: 'b'.repeat(64), lang: 'en', status: 'viewed', version: 2 }, error: null }))
        : table === 'events'
          ? chain(() => ({ data: gigs, error: null }), (f) => { eventsFilter = f; })
          : chain(() => ({ data: [], error: null })),
  },
}));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: async () => {
    throw new Error('no PDF in tests');
  },
  uploadQuotePdfForSharing: async () => null,
}));
vi.mock('@/lib/usePlan', () => ({ fetchBandPlan: async () => null }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: async () => ({}),
}));

import { republishClientQuote, withGigSchedule } from '../quoteLinks';
import type { Quote } from '@/app/data/quotes';

const quote = {
  id: QUOTE,
  quoteNumber: 'Q-2027-0003',
  clientName: 'Riverside Events',
  eventName: 'Holiday Party',
  eventDate: '2027-01-15',
  eventTimeStart: '20:00',
  eventTimeEnd: '23:30',
  convertedToEventId: GIG,
  total: 4200,
  currency: 'USD',
} as unknown as Quote;

const published = () => {
  const call = mockRpc.mock.calls.find(([fn]) => fn === 'bw_quote_link_publish');
  return call?.[1] as { p_snapshot: { date: string | null; start: string | null; end: string | null } } | undefined;
};

beforeEach(() => {
  mockRpc.mockReset();
  mockRpc.mockResolvedValue({ data: [{ token: 'b'.repeat(64), status: 'viewed', version: 3, revoked: false }], error: null });
  eventsFilter = null;
  gigs = [];
});

describe('the client page follows the gig (re-audit #1)', () => {
  it("publishing again after the gig moved shows the gig's date and times", async () => {
    gigs = [{ id: GIG, event_date: '2027-01-16', date: null, start_time: '21:00:00', time: null, end_time: '23:59:00', created_at: '2026-12-01T10:00:00Z' }];
    const res = await republishClientQuote(quote, BAND, 'The Hudson Horns');
    expect(res.error).toBeNull();
    expect(eventsFilter).toContain(`quote_id.eq.${QUOTE}`);
    expect(eventsFilter).toContain(`id.eq.${GIG}`);
    expect(published()?.p_snapshot).toMatchObject({ date: '2027-01-16', start: '21:00', end: '23:59' });
  });

  it("the converted gig first, as the database picks it; none: the quote's own", async () => {
    gigs = [
      { id: OTHER, event_date: '2027-02-01', start_time: '19:00:00', end_time: null, created_at: '2026-11-01T10:00:00Z' },
      { id: GIG, event_date: '2027-01-16', start_time: '20:00:00', end_time: '23:30:00', created_at: '2026-12-01T10:00:00Z' },
    ];
    await republishClientQuote(quote, BAND, 'The Hudson Horns');
    expect(published()?.p_snapshot.date).toBe('2027-01-16');
    mockRpc.mockClear();
    gigs = [];
    await republishClientQuote(quote, BAND, 'The Hudson Horns');
    expect(published()?.p_snapshot).toMatchObject({ date: '2027-01-15', start: '20:00', end: '23:30' });
  });

  it('only what the quote has counts (no start time: the 8 PM default stays off the page)', () => {
    const gig = { date: '2027-01-15', start: '20:00:00', end: null };
    const noTimes = { eventDate: '2027-01-15', eventTimeStart: '', eventTimeEnd: undefined } as Partial<Quote>;
    expect(withGigSchedule(noTimes, gig)).toBe(noTimes);
    expect(withGigSchedule(quote, null)).toBe(quote);
    // A gig with no end keeps the quote's end, as 266 does.
    expect(withGigSchedule(quote, { date: '2027-01-16', start: null, end: null })).toMatchObject({
      eventDate: '2027-01-16', eventTimeStart: '20:00', eventTimeEnd: '23:30',
    });
  });
});
