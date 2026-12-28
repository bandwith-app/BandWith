/**
 * 12-20 #126: a copy of a quote is a new booking: it waits for its own date,
 * is valid from today, and never carries the option the first client chose;
 * the date picked for it is held as a new quote's.
 * 12-20 #155: the quotes' value has one rule (open, not expired) and one total
 * per currency, for Home's card as for the Quotes list.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockCreateEvent = vi.fn();
const mockSaveLineup = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: { from: (table: string) => mockFrom(table), rpc: (fn: string, args: unknown) => mockRpc(fn, args) },
  getSafeUser: () => Promise.resolve({ data: { user: { id: 'user-1' } } }),
}));
vi.mock('../events', () => ({ createEvent: (...a: unknown[]) => mockCreateEvent(...a) }));
vi.mock('../eventMemberMoney', () => ({ saveEventLineup: (...a: unknown[]) => mockSaveLineup(...a) }));

import { duplicateQuote, getQuoteStats, holdQuoteDate } from '../quotes';
import { isPipelineQuote, quotePipeline } from '@/lib/quotePipeline';

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';
const EVENT = '33333333-3333-4333-8333-333333333333';
const USER2 = '44444444-4444-4444-8444-444444444444';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('#126: Duplicate', () => {
  const run = async (original: Record<string, unknown>) => {
    mockRpc.mockResolvedValue({ data: 'BW-2026-0040', error: null });
    const insert = vi.fn().mockReturnValue({ select: () => ({ single: () => Promise.resolve({ data: { id: 'new' }, error: null }) }) });
    mockFrom.mockImplementation((table: string) =>
      table === 'quote_musicians'
        ? { select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }), insert: vi.fn().mockResolvedValue({ error: null }) }
        : { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: original, error: null }) }) }), insert },
    );
    const { error } = await duplicateQuote(QUOTE);
    expect(error).toBeNull();
    return insert.mock.calls[0][0];
  };

  it('the copy waits for its own date and is named as a copy', async () => {
    const row = await run({
      id: QUOTE, band_id: BAND, quote_number: 'BW-2026-0004', status: 'sent', client_name: 'Northwind Conferences',
      event_name: 'Year-End Gala', event_date: '2026-12-31', event_time_start: '20:00', valid_until: '2026-11-01',
    });
    expect(row.event_date ?? null).toBeNull();
    expect(row.event_name).toBe('Year-End Gala (copy)');
    // The times and everything else stay.
    expect(row).toMatchObject({ event_time_start: '20:00', client_name: 'Northwind Conferences', status: 'draft' });
  });

  it('audit L6: nor when the original was accepted, and its deposit’s due date', async () => {
    const row = await run({
      id: QUOTE, band_id: BAND, status: 'accepted', client_name: 'Northwind Conferences', event_name: 'Year-End Gala',
      accepted_at: '2026-10-01T10:00:00Z', deposit_due_date: '2026-10-15', deposit_percentage: 30,
    });
    expect(row).not.toHaveProperty('accepted_at');
    expect(row).not.toHaveProperty('deposit_due_date');
    expect(row.deposit_percentage).toBe(30);
  });

  it('never carries the option the original’s client chose', async () => {
    const row = await run({
      id: QUOTE, band_id: BAND, quote_number: 'BW-2026-0004', status: 'accepted', client_name: 'Emma Parker',
      presentation: { validityDays: 21, acceptedOptionId: 'opt-duo' },
    });
    expect(row.presentation).toEqual({ validityDays: 21 });
  });
});

describe('#126: holdQuoteDate', () => {
  /** The quotes table: the stored row it reads, and what linking the event answers. */
  const quotesTable = (linked: unknown[], stored: Record<string, unknown> = { converted_to_event_id: null, status: 'draft' }) => {
    const update = vi.fn().mockReturnValue({ eq: () => ({ is: () => ({ select: () => Promise.resolve({ data: linked, error: null }) }) }) });
    const del = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) });
    const select = vi.fn().mockReturnValue({ eq: () => ({
      maybeSingle: () => Promise.resolve({ data: stored, error: null }),
      // (events by quote_id: none)
      neq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
    }) });
    return { update, delete: del, select };
  };
  const GALA = { eventName: 'Year-End Gala (copy)', eventDate: '2027-02-14', eventTimeStart: '20:00', venueName: 'Liberty Hall', total: 4700, currency: 'usd' };

  it('holds the date with a tentative event linked to the quote, with its lineup', async () => {
    mockCreateEvent.mockResolvedValue({ data: { id: EVENT }, error: null });
    mockSaveLineup.mockResolvedValue({ error: null });
    const quotes = quotesTable([{ id: QUOTE }]);
    mockFrom.mockImplementation(() => quotes);
    const { data, error } = await holdQuoteDate(QUOTE, BAND, GALA, [{ user_id: USER2, instrument: 'Drums', fee: 400 }]);
    expect(error).toBeNull();
    expect(data).toBe(EVENT);
    expect(mockCreateEvent.mock.calls[0][0]).toMatchObject({ band_id: BAND, status: 'tentative', event_date: '2027-02-14', currency: 'USD', fee: 4700 });
    expect(quotes.update).toHaveBeenCalledWith({ converted_to_event_id: EVENT });
    expect(mockSaveLineup.mock.calls[0][0]).toBe(EVENT);
    expect(mockSaveLineup.mock.calls[0][1]).toEqual([expect.objectContaining({ user_id: USER2, status: 'pending', fee: 400 })]);
  });

  it('a quote that already holds a date: the new event is taken back', async () => {
    mockCreateEvent.mockResolvedValue({ data: { id: EVENT }, error: null });
    const none = { limit: () => Promise.resolve({ data: [], error: null }) };
    const stored = quotesTable([]);
    // (No quote points at the new event, nobody is on it, no to-dos: quoteSaveSteps' sweepHolds.)
    const quotes = { ...stored, select: () => ({ eq: (c: string) => (c === 'id' ? stored.select().eq() : none) }) };
    const empty = { select: () => ({ eq: () => ({ ...none, then: (res: (v: unknown) => void) => res({ data: [], error: null }) }) }) };
    const events = {
      delete: vi.fn().mockReturnValue({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }),
      select: () => ({ eq: () => ({
        neq: () => none,
        maybeSingle: () => Promise.resolve({ data: { id: EVENT, status: 'tentative', setlist_id: null, created_at: 'x', updated_at: 'x' }, error: null }),
      }) }),
    };
    mockFrom.mockImplementation((t: string) => (t === 'events' ? events : t === 'quotes' ? quotes : empty));
    const { data } = await holdQuoteDate(QUOTE, BAND, { eventDate: '2027-02-14' });
    expect(data).toBeNull();
    expect(events.delete).toHaveBeenCalled();
  });

  it('no date: nothing is held', async () => {
    const { data } = await holdQuoteDate(QUOTE, BAND, { eventDate: '' });
    expect(data).toBeNull();
    expect(mockCreateEvent).not.toHaveBeenCalled();
  });

  // Review H1: the stored quote decides, so a save after a failed first try holds the date.
  it('the stored quote already linked to an event: nothing is created', async () => {
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }], { converted_to_event_id: EVENT, status: 'draft' }));
    const { data, error } = await holdQuoteDate(QUOTE, BAND, GALA);
    expect(data).toBeNull();
    expect(error).toBeNull();
    expect(mockCreateEvent).not.toHaveBeenCalled();
  });

  it('a quote that is no draft any more: nothing is created', async () => {
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }], { converted_to_event_id: null, status: 'sent' }));
    await holdQuoteDate(QUOTE, BAND, GALA);
    expect(mockCreateEvent).not.toHaveBeenCalled();
  });

  it.each(['sent', 'viewed', 'negotiating'])('a %s quote dated after it was sent: its date is held', async (status) => {
    mockCreateEvent.mockResolvedValue({ data: { id: EVENT }, error: null });
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }], { converted_to_event_id: null, status }));
    const { data } = await holdQuoteDate(QUOTE, BAND, GALA, null, { dateAdded: true });
    expect(data).toBe(EVENT);
  });

  it('answered meanwhile: a date added later holds nothing', async () => {
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }], { converted_to_event_id: null, status: 'declined' }));
    const { data } = await holdQuoteDate(QUOTE, BAND, GALA, null, { dateAdded: true });
    expect(data).toBeNull();
    expect(mockCreateEvent).not.toHaveBeenCalled();
  });

  it('a first try that failed (the stored quote has its date, no event): the next save holds it', async () => {
    mockCreateEvent.mockResolvedValueOnce({ data: null, error: new Error('network') });
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }]));
    const first = await holdQuoteDate(QUOTE, BAND, GALA);
    expect(first.data).toBeNull();
    expect(first.error?.message).toBe('network');
    mockCreateEvent.mockResolvedValueOnce({ data: { id: EVENT }, error: null });
    const second = await holdQuoteDate(QUOTE, BAND, GALA);
    expect(second).toMatchObject({ data: EVENT, error: null });
  });

  it('the lineup failing is reported on its own: the date is held, the lineup tried twice', async () => {
    mockCreateEvent.mockResolvedValue({ data: { id: EVENT }, error: null });
    mockSaveLineup.mockResolvedValue({ error: new Error('lineup refused') });
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }]));
    const out = await holdQuoteDate(QUOTE, BAND, GALA, [{ user_id: USER2, instrument: 'Drums', fee: 400 }]);
    expect(out.data).toBe(EVENT);
    expect(out.error).toBeNull();
    expect(out.lineupError?.message).toBe('lineup refused');
    expect(mockSaveLineup).toHaveBeenCalledTimes(2);
  });

  it('a lineup that works on the second try is no error', async () => {
    mockCreateEvent.mockResolvedValue({ data: { id: EVENT }, error: null });
    mockSaveLineup.mockResolvedValueOnce({ error: new Error('blip') }).mockResolvedValueOnce({ error: null });
    mockFrom.mockImplementation(() => quotesTable([{ id: QUOTE }]));
    const out = await holdQuoteDate(QUOTE, BAND, GALA, [{ user_id: USER2, instrument: 'Drums', fee: 400 }]);
    expect(out).toMatchObject({ data: EVENT, error: null });
    expect(out.lineupError ?? null).toBeNull();
  });
});

describe('#155: one rule for the pipeline', () => {
  const today = '2026-12-21';
  it('open quotes (drafts and those out with the client, not expired), never settled ones', () => {
    expect(isPipelineQuote({ status: 'DRAFT' }, today)).toBe(true);
    expect(isPipelineQuote({ status: 'negotiating', validUntil: '2027-01-04' }, today)).toBe(true);
    expect(isPipelineQuote({ status: 'sent', valid_until: '2026-12-01' }, today)).toBe(false);
    expect(isPipelineQuote({ status: 'ACCEPTED' }, today)).toBe(false);
    expect(isPipelineQuote({ status: 'declined' }, today)).toBe(false);
    expect(isPipelineQuote({ status: 'archived' }, today)).toBe(false);
  });

  it('one total per currency, the band’s first', () => {
    const rows = quotePipeline(
      [
        { status: 'sent', total: 1000, currency: 'EUR' },
        { status: 'draft', total: 1900, currency: 'USD' },
        { status: 'negotiating', total: 4700, currency: 'usd' },
        { status: 'accepted', total: 3600, currency: 'USD' },
      ],
      { firstCurrency: 'USD', today },
    );
    expect(rows).toEqual([
      { currency: 'USD', count: 2, total: 6600 },
      { currency: 'EUR', count: 1, total: 1000 },
    ]);
  });

  /** The quotes table returns `rows`; the band's currency is `bandCurrency`. */
  const statsDb = (rows: Record<string, unknown>[], bandCurrency: string | null) =>
    mockFrom.mockImplementation((table: string) =>
      table === 'bands'
        ? { select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { pricing_currency: bandCurrency }, error: null }) }) }) }
        : { select: () => ({ eq: () => ({ neq: () => ({ order: () => ({ range: () => Promise.resolve({ data: rows, error: null }) }) }) }) }) },
    );

  it('getQuoteStats counts and adds up by the same rule, never across currencies', async () => {
    statsDb(
      [
        { status: 'draft', total: 1900, currency: 'USD', valid_until: null },
        { status: 'negotiating', total: 4700, currency: 'USD', valid_until: '2999-01-01' },
        { status: 'accepted', total: 3600, currency: 'USD', valid_until: null },
        { status: 'sent', total: 1000, currency: 'EUR', valid_until: '2999-01-01' },
      ],
      'USD',
    );
    const { data } = await getQuoteStats(BAND);
    expect(data?.pendingQuotes).toBe(3);
    expect(data?.totalPipeline).toBe(6600);
    expect(data?.pipeline).toEqual([
      { currency: 'USD', count: 2, total: 6600 },
      { currency: 'EUR', count: 1, total: 1000 },
    ]);
  });

  it('getQuoteStats leaves out quotes whose gig is past and drafts past their date (review H2)', async () => {
    statsDb(
      [
        { status: 'draft', total: 1900, currency: 'USD', valid_until: null, event_date: '2020-01-05' },
        { status: 'draft', total: 700, currency: 'USD', valid_until: '2020-01-01', event_date: null },
        { status: 'sent', total: 4700, currency: 'USD', valid_until: '2999-01-01', event_date: '2999-12-31' },
        { status: 'draft', total: 300, currency: 'USD', valid_until: null, event_date: null },
      ],
      'USD',
    );
    const { data } = await getQuoteStats(BAND);
    expect(data?.pendingQuotes).toBe(2);
    expect(data?.totalPipeline).toBe(5000);
  });

  it('getQuoteStats: accepted revenue in the band currency, the others listed apart (never added in)', async () => {
    statsDb(
      [
        { status: 'accepted', total: 3600, currency: 'USD', valid_until: null },
        { status: 'accepted', total: 2000, currency: 'EUR', valid_until: null },
        { status: 'accepted', total: 500, currency: 'eur', valid_until: null },
        { status: 'accepted', total: 800, currency: 'GBP', valid_until: null },
        { status: 'accepted', total: 700, currency: null, valid_until: null },
        { status: 'draft', total: 1900, currency: 'USD', valid_until: null },
      ],
      'EUR',
    );
    const { data } = await getQuoteStats(BAND);
    // Euros only (a quote with no currency is in the band's): 2,000 + 500 + 700, not 7,600.
    expect(data?.acceptedRevenue).toBe(3200);
    expect(data?.accepted).toEqual([
      { currency: 'EUR', count: 3, total: 3200 },
      { currency: 'USD', count: 1, total: 3600 },
      { currency: 'GBP', count: 1, total: 800 },
    ]);
    // The open draft is in dollars: nothing open in euros, the dollars listed apart.
    expect(data?.totalPipeline).toBe(0);
    expect(data?.pipeline).toEqual([{ currency: 'USD', count: 1, total: 1900 }]);
    expect(data?.currency).toBe('EUR');
  });
});
