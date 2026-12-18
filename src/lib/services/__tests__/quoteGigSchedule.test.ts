/**
 * Re-audit #1 (final audit 12-18), round 3: a quote and its gig that disagree
 * on a date or time the quote sets (a gig moved on its own, or a quote moved
 * whose gig failed to follow) leave two dates. Neither wins: 266 answers
 * "stale", and publishing again is refused with a "make them match" error
 * instead of picking one. Only what the quote has counts (a quote with no start
 * time got a gig at 8 PM by default), as 266 reads it. Re-audit #5: an accepted
 * quote is reshared with the schedule its client accepted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';

let gigs: Record<string, unknown>[];
let acceptedRow: Record<string, unknown> | null = null;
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
        ? chain(() => ({ data: acceptedRow ?? { quote_id: QUOTE, token: 'b'.repeat(64), lang: 'en', status: 'viewed', version: 2 }, error: null }))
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

import {
  getAcceptedSchedule,
  gigScheduleConflict,
  isGigMismatchError,
  republishClientQuote,
  withAcceptedSchedule,
} from '../quoteLinks';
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
  acceptedRow = null;
});

describe('quote and gig must agree before the page is published again (re-audit #1, round 3)', () => {
  it('the gig moved on its own: nothing is published, the admin is told to make them match', async () => {
    gigs = [{ id: GIG, event_date: '2027-01-16', date: null, start_time: '21:00:00', time: null, end_time: '23:59:00', created_at: '2026-12-01T10:00:00Z' }];
    const res = await republishClientQuote(quote, BAND, 'The Hudson Horns');
    expect(isGigMismatchError(res.error)).toBe(true);
    expect(res.previous).toBe(2);
    expect(published()).toBeUndefined();
    expect(eventsFilter).toContain(`quote_id.eq.${QUOTE}`);
    expect(eventsFilter).toContain(`id.eq.${GIG}`);
  });

  it("a gig that agrees (or none): the quote's own date and times are published", async () => {
    gigs = [{ id: GIG, event_date: '2027-01-15', start_time: '20:00:00', end_time: '23:30:00', created_at: '2026-12-01T10:00:00Z' }];
    expect((await republishClientQuote(quote, BAND, 'The Hudson Horns')).error).toBeNull();
    expect(published()?.p_snapshot).toMatchObject({ date: '2027-01-15', start: '20:00', end: '23:30' });
    mockRpc.mockClear();
    gigs = [];
    expect((await republishClientQuote(quote, BAND, 'The Hudson Horns')).error).toBeNull();
    expect(published()?.p_snapshot).toMatchObject({ date: '2027-01-15', start: '20:00', end: '23:30' });
  });

  it('the converted gig is the one compared, as the database picks it', async () => {
    gigs = [
      { id: OTHER, event_date: '2027-02-01', start_time: '19:00:00', end_time: null, created_at: '2026-11-01T10:00:00Z' },
      { id: GIG, event_date: '2027-01-15', start_time: '20:00:00', end_time: '23:30:00', created_at: '2026-12-01T10:00:00Z' },
    ];
    expect((await republishClientQuote(quote, BAND, 'The Hudson Horns')).error).toBeNull();
  });

  it('only what the quote sets counts (no start time: the 8 PM default is no conflict)', () => {
    const noTimes = { eventDate: '2027-01-15', eventTimeStart: '', eventTimeEnd: undefined } as Partial<Quote>;
    expect(gigScheduleConflict(noTimes, { date: '2027-01-15', start: '20:00:00', end: '23:00:00' })).toBe(false);
    expect(gigScheduleConflict(quote, null)).toBe(false);
    expect(gigScheduleConflict(quote, { date: '2027-01-15', start: null, end: null })).toBe(false);
    expect(gigScheduleConflict(quote, { date: '2027-01-15', start: '21:00:00', end: null })).toBe(true);
    expect(gigScheduleConflict(quote, { date: '2027-01-15', start: '20:00:00', end: '23:00:00' })).toBe(true);
  });
});

describe('an accepted quote is reshared with what the client accepted (re-audit #5)', () => {
  it("reads the accepted page's date and times and puts them on the quote", async () => {
    acceptedRow = { accepted_snapshot: { date: '2027-01-15', start: '20:00', end: '23:30', total: 4200 } };
    const acc = await getAcceptedSchedule(QUOTE);
    expect(acc).toEqual({ date: '2027-01-15', start: '20:00', end: '23:30' });
    const moved = { ...quote, eventDate: '2027-01-16', eventTimeStart: '21:00' } as Quote;
    expect(withAcceptedSchedule(moved, acc)).toMatchObject({ eventDate: '2027-01-15', eventTimeStart: '20:00', eventTimeEnd: '23:30' });
    expect(withAcceptedSchedule(moved, null)).toBe(moved);
  });
});
