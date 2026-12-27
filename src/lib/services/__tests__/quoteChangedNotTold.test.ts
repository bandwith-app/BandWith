/**
 * The quote journey, Q5 (Dec 26): the admin moves the day of a quote already sent, saves, and
 * closes the app before the new version is published. The client keeps the old day, and the app
 * said "You replied, no answer yet".
 *
 * What the client has and what is saved are compared on any device; the new version leaves
 * before its PDF is made; and an acceptance of the old version gives the gig what was accepted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tables = vi.hoisted(() => ({ rows: {} as Record<string, any[]>, updates: [] as { table: string; values: any; id?: string }[], rpc: vi.fn(), pdf: vi.fn(), money: null as Error | null }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const filters: ((r: any) => boolean)[] = [];
    let values: any = null;
    const run = () => {
      const rows = (tables.rows[table] ?? []).filter((r) => filters.every((f) => f(r)));
      if (values) rows.forEach((r) => { Object.assign(r, values); tables.updates.push({ table, values, id: r.id }); });
      return rows;
    };
    const q: any = {
      select: () => q,
      order: () => q,
      limit: () => q,
      not: (k: string, op: string, v: any) => (op === 'is' && v === null && filters.push((r) => r[k] !== null && r[k] !== undefined), q),
      or: () => q,
      eq: (k: string, v: any) => (filters.push((r) => r[k] === v), q),
      in: (k: string, v: any[]) => (filters.push((r) => v.includes(r[k])), q),
      update: (v: any) => ((values = v), q),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: any, no: any) => Promise.resolve({ data: run(), error: null }).then(ok, no),
    };
    return q;
  };
  return { supabase: { from, rpc: tables.rpc, functions: { invoke: vi.fn() } }, getSafeUser: async () => ({ data: { user: null } }) };
});
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: async () => ({ data: [], error: tables.money }) }));
vi.mock('@/lib/services/pricing', async (orig) => ({ ...(await orig<typeof import('@/lib/services/pricing')>()), getBandPricing: async () => ({}) }));
vi.mock('@/lib/services/quotePdf', () => ({ generateQuotePdf: tables.pdf, uploadQuotePdfForSharing: async () => 'https://x.supabase.co/q.pdf' }));
vi.mock('@/lib/usePlan', () => ({ fetchBandPlan: async () => null }));

import { getQuoteSignals } from '../quoteSignals';
import { buildClientQuoteSnapshot, republishClientQuote } from '../quoteLinks';
import { differenceText, quoteDifferences } from '../quoteVersion';
import { confirmQuoteEventAsGig, dbQuoteToAppQuote, gigFromAcceptedQuote, recordQuoteDeposit } from '../quotes';
import { quoteTurn, quoteStateText } from '@/lib/quoteTurn';
import { yourTurn } from '@/lib/yourTurn';

const Q = '22222222-2222-4222-8222-222222222222';
const BAND = '33333333-3333-4333-8333-333333333333';
const GIG = '44444444-4444-4444-8444-444444444444';
const t = (s: string, vars?: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k) => String(vars?.[k] ?? ''));
const quote: any = {
  id: Q, quoteNumber: 'Q-2027-0042', clientName: 'Nora Patel', clientEmail: 'nora@example.com', eventName: 'Winter Party', eventType: 'corporate',
  eventDate: '2027-01-16', eventTimeStart: '20:00', eventTimeEnd: '23:00', venueName: 'Old Mill', venueCity: 'Beacon, NY', status: 'NEGOTIATING',
  currency: 'USD', baseFee: 2400, subtotal: 2400, total: 2400, vatRate: 0, musicianCount: 4, numberOfSets: 2, setDuration: 60, validUntil: '2027-01-10',
  specialTerms: 'Two meals for the crew.', clientNotes: '',
};
const row: any = {
  id: Q, band_id: BAND, quote_number: 'Q-2027-0042', client_name: 'Nora Patel', client_email: 'nora@example.com', event_name: 'Winter Party', event_type: 'corporate',
  event_date: '2027-01-16', event_time_start: '20:00', event_time_end: '23:00', venue_name: 'Old Mill', venue_city: 'Beacon, NY', status: 'negotiating',
  currency: 'USD', base_fee: 2400, subtotal: 2400, total: 2400, vat_rate: 0, musicians_count: 4, valid_until: '2027-01-10', converted_to_event_id: GIG, musicians: [],
};
const sent = [
  { id: 'a1', quote_id: Q, kind: 'sent', body: null, created_at: '2026-11-10T10:00:00Z', version: 1 },
  { id: 'a2', quote_id: Q, kind: 'client_message', body: 'Could we do the 23rd?', created_at: '2026-11-12T10:00:00Z', version: 1 },
  { id: 'a3', quote_id: Q, kind: 'band_reply', body: 'Yes, we can.', created_at: '2026-11-12T11:00:00Z', version: 1 },
];
const linkRow = (over: any = {}) => ({
  id: 'l1', quote_id: Q, band_id: BAND, token: 'a'.repeat(64), lang: 'en', status: 'discussing', version: 1, first_viewed_at: '2026-11-11T10:00:00Z', revoked_at: null,
  snapshot: buildClientQuoteSnapshot(quote, 'en'), ...over,
});

beforeEach(() => {
  tables.rows = { quote_links: [linkRow()], quote_activity: [...sent], events: [], quotes: [{ ...row }] };
  tables.updates.length = 0;
  tables.money = null;
  tables.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  tables.pdf.mockReset().mockResolvedValue({ pdfBlob: new Blob(), fileName: 'q.pdf' });
});

const stateOf = async (q: any) => {
  const s = await getQuoteSignals(BAND, [q]);
  const turn = quoteTurn(q, s?.[Q] ?? null, '2026-11-13');
  return [quoteStateText(turn.state, t), turn.step];
};

describe('what is saved against what the client has', () => {
  it('nothing changed: the band replied, and waits', async () => {
    expect(await stateOf(quote)).toEqual(['You replied, no answer yet', null]);
  });

  it.each([
    ['the day', { eventDate: '2027-01-23' }],
    ['the hours', { eventTimeStart: '19:00' }],
    ['the place', { venueName: 'Harbor Hall' }],
    ['the city', { venueCity: 'Hudson, NY' }],
    ['the price', { baseFee: 2600, subtotal: 2600, total: 2600 }],
    ['the terms', { specialTerms: 'Three meals for the crew.' }],
    ['the sets', { numberOfSets: 3 }],
    ['what is included, at the same price', { baseFee: 2200, customItems: [{ name: 'DJ set', price: 200 }] }],
  ])('%s changed and never published: the client was not told, and the button sends it', async (_what, change) => {
    expect(await stateOf({ ...quote, ...change })).toEqual(['Changed, client not told', 'update']);
  });

  // Dec 26: moved from the gig's page, the client's yes is refused ("stale", 266) and the quote said nothing.
  it.each([
    ['another day', { event_date: '2027-01-23' }, true],
    ['another start', { start_time: '19:00:00' }, true],
    ['the same day and hours', {}, false],
    ['hours nobody set', { start_time: null, end_time: null }, false],
    ['canceled', { event_date: '2027-01-23', status: 'cancelled' }, false],
  ])('its gig has %s', async (_what, change, apart) => {
    tables.rows.events = [{ id: GIG, quote_id: Q, band_id: BAND, status: 'pending', event_date: '2027-01-16', start_time: '20:00:00', end_time: '23:00:00', created_at: '2026-11-01T10:00:00Z', ...change }];
    expect(await stateOf({ ...quote, convertedToEventId: GIG })).toEqual(apart ? ['Its gig has another date or time', 'match'] : ['You replied, no answer yet', null]);
  });

  // Dec 26: a quote made in the app holds its gig by converted_to_event_id alone, and the event's quote_id is empty. Read
  // by quote_id only, the gig was "unknown": no "Played, balance not asked" anywhere, twenty days after the gig.
  it.each([
    ['confirmed', '2026-10-24', ['Played, balance not asked', 'balance'], 'turn'],
    ['tentative', '2027-01-16', ['Accepted, gig not confirmed', 'gig'], 'turn'],
  ])('a gig tied from the quote’s side only, %s', async (status, event_date, says, group) => {
    tables.rows.events = [{ id: GIG, quote_id: null, band_id: BAND, status, event_date, start_time: '20:00:00', end_time: '23:00:00', created_at: '2026-11-01T10:00:00Z' }];
    const q = { ...quote, status: 'ACCEPTED', eventDate: event_date, convertedToEventId: GIG };
    expect(await stateOf(q)).toEqual(says);
    const signals = await getQuoteSignals(BAND, [q]);
    expect(quoteTurn(q, signals![Q], '2026-11-13').group).toBe(group);
    const rows = yourTurn({ today: '2026-11-13', userId: 'u1', isAdmin: true, events: [], quotes: [q], quoteSignals: signals });
    expect(rows.map((r) => r.kind)).toEqual(['quote']);
  });

  it('the gigs’ money could not be read: nothing is said, never "balance not asked" of a gig that may be paid', async () => {
    tables.rows.events = [{ id: GIG, quote_id: null, band_id: BAND, status: 'confirmed', event_date: '2026-10-24', start_time: '20:00:00', end_time: '23:00:00', created_at: '2026-11-01T10:00:00Z' }];
    const q = { ...quote, status: 'ACCEPTED', eventDate: '2026-10-24', convertedToEventId: GIG };
    tables.money = new Error('unreadable');
    expect(await getQuoteSignals(BAND, [q])).toBeNull();
    tables.money = null;
    // With its times: a show still on after midnight hasn't been played.
    expect((await getQuoteSignals(BAND, [q]))![Q]).toMatchObject({ gig: 'confirmed', gigStart: '20:00:00', gigEnd: '23:00:00' });
  });

  it('moved from the gig’s page, tied from the quote’s side only', async () => {
    tables.rows.events = [{ id: GIG, quote_id: null, band_id: BAND, status: 'tentative', event_date: '2027-01-23', start_time: '20:00:00', end_time: '23:00:00', created_at: '2026-11-01T10:00:00Z' }];
    expect(await stateOf({ ...quote, convertedToEventId: GIG })).toEqual(['Its gig has another date or time', 'match']);
  });

  it('a quote kept under its client’s name, its day on the page: that is no other title', () => {
    const mine = { ...quote, eventName: 'Nora Patel' };
    const had = { snapshot: buildClientQuoteSnapshot(mine, 'en'), lang: 'en' };
    expect(had.snapshot.title).toBe('January 16, 2027');
    expect(quoteDifferences({ ...mine, venueName: 'Harbor Hall' }, had).map((d) => d.fact)).toEqual(['place']);
    expect(quoteDifferences({ ...mine, eventDate: '2027-01-23' }, had).map((d) => d.fact)).toEqual(['day']);
    // A name given or taken away is.
    expect(quoteDifferences({ ...mine, eventName: 'Winter Party' }, had).map((d) => d.fact)).toEqual(['title']);
    expect(quoteDifferences(mine, { snapshot: buildClientQuoteSnapshot(quote, 'en'), lang: 'en' }).map((d) => d.fact)).toEqual(['title']);
  });

  it('nobody touched it: the price list changed, or the app is newer', () => {
    // A quote that leaves the tax, the deposit and the band's size to the price list.
    const bare = { ...quote, vatRate: undefined, depositPercentage: undefined, musicianCount: undefined };
    const had = buildClientQuoteSnapshot(bare, 'en', { default_vat_rate: 8, default_deposit_rate: 30, core_members_count: 5 } as any);
    expect(quoteDifferences(bare, { snapshot: had, lang: 'en' })).toEqual([]);
    // An older summary that only had its title: nothing to compare is no change.
    expect(quoteDifferences(quote, { snapshot: { v: 1, ref: 'Q', title: 'Winter Party' }, lang: 'en' })).toEqual([]);
    expect(quoteDifferences(quote, { snapshot: null })).toEqual([]);
  });

  it('a condition is said by its name; an older summary without conditions, and the usual ones: nothing', () => {
    const had = buildClientQuoteSnapshot(quote, 'en');
    const strict = quoteDifferences({ ...quote, cancellationPolicy: 'strict', paymentMethods: ['bank_transfer', 'cash'] }, { snapshot: had, lang: 'en' });
    expect(strict.map((x) => differenceText(x, t))).toEqual(['Changed: Cancellation.', 'Changed: How to pay.']);
    const { conditions: _none, ...old } = had;
    expect(quoteDifferences({ ...quote, venueName: 'Harbor Hall' }, { snapshot: old, lang: 'en' }).map((x) => x.fact)).toEqual(['place']);
  });

  it('says what the client has', () => {
    const d = quoteDifferences({ ...quote, eventDate: '2027-01-23' }, { snapshot: buildClientQuoteSnapshot(quote, 'en'), lang: 'en' });
    expect(d.map((x) => differenceText(x, t))).toEqual(['The client has: Sat, Jan 16. Your quote says Sat, Jan 23.']);
  });

  it('Home has it from the same read, the quote as it is saved', async () => {
    const home = async () => {
      const q = dbQuoteToAppQuote(tables.rows.quotes[0]);
      return yourTurn({ today: '2026-11-13', isAdmin: true, events: [], quotes: [q], quoteSignals: await getQuoteSignals(BAND, [q]) }).map((i) => (i.kind === 'quote' ? i.turn.state : i.kind));
    };
    tables.rows.quote_links = [linkRow({ snapshot: buildClientQuoteSnapshot(dbQuoteToAppQuote(row), 'en') })];
    expect(await home()).toEqual([]);
    Object.assign(tables.rows.quotes[0], { event_date: '2027-01-23' });
    expect(await home()).toEqual(['changed']);
    // Answered, or its page turned off: nothing to send.
    Object.assign(tables.rows.quote_links[0], { status: 'accepted' });
    expect(await home()).toEqual([]);
    Object.assign(tables.rows.quote_links[0], { status: 'discussing' });
    // The gig moved instead, and the client has what is saved: Home was silent (Dec 26).
    Object.assign(tables.rows.quotes[0], { event_date: '2027-01-16' });
    tables.rows.events = [{ id: GIG, quote_id: Q, band_id: BAND, status: 'pending', event_date: '2027-01-23', start_time: '20:00:00', end_time: '23:00:00', created_at: '2026-11-01T10:00:00Z' }];
    expect(await home()).toEqual(['gig_apart']);
  });
});

describe('the new version leaves before its PDF', () => {
  it('is published at once, then again with the PDF, on the version just made', async () => {
    tables.rpc.mockImplementation(async (_fn: string, args: any) => ({ data: [{ token: 'a'.repeat(64), status: 'discussing', version: args.p_pdf_url ? args.p_version : 2, revoked: false }], error: null }));
    let publishedBeforePdf = 0;
    tables.pdf.mockImplementation(async () => {
      publishedBeforePdf = tables.rpc.mock.calls.length;
      return { pdfBlob: new Blob(), fileName: 'q.pdf' };
    });
    const res = await republishClientQuote({ ...quote, eventDate: '2027-01-23' }, BAND, 'Velvet Static');
    expect(publishedBeforePdf).toBe(1);
    const calls = tables.rpc.mock.calls.filter(([fn]) => fn === 'bw_quote_link_publish').map(([, a]) => [a.p_version, a.p_snapshot.date, !!a.p_pdf_url]);
    expect(calls).toEqual([[1, '2027-01-23', false], [2, '2027-01-23', true]]);
    expect(res).toMatchObject({ data: 2, error: null, previous: 1 });
  });

  it('a PDF that can’t be made takes nothing back', async () => {
    tables.rpc.mockResolvedValue({ data: [{ token: 'a'.repeat(64), status: 'discussing', version: 2, revoked: false }], error: null });
    tables.pdf.mockRejectedValue(new Error('no memory'));
    expect(await republishClientQuote({ ...quote, eventDate: '2027-01-23' }, BAND, 'Velvet Static')).toMatchObject({ data: 2, error: null });
  });
});

describe('the client accepted the version they had', () => {
  const accepted = (by: string | null = null) => {
    tables.rows.quote_links = [linkRow({ status: 'accepted', accepted_version: 1, accepted_snapshot: buildClientQuoteSnapshot(quote, 'en') })];
    tables.rows.quote_activity.push({ id: 'a4', quote_id: Q, kind: 'accepted', body: 'Nora Patel', created_at: '2026-11-13T10:00:00Z', version: 1, actor_id: by } as any);
    Object.assign(tables.rows.quotes[0], { status: 'accepted', venue_name: 'Harbor Hall', venue_address: '5 Water St' });
    tables.rows.events = [{ id: GIG, quote_id: Q, band_id: BAND, status: 'tentative', venue_name: 'Harbor Hall', venue: 'Harbor Hall', venue_city: 'Beacon, NY', venue_address: '5 Water St' }];
    tables.rpc.mockImplementation(async (fn: string) => (fn === 'bw_quote_confirm_gig' ? { data: { event_id: GIG, confirmed: true }, error: null } : { data: null, error: null }));
  };

  it('names what was accepted and what the quote says now', () => {
    const d = quoteDifferences({ ...quote, venueName: 'Harbor Hall', numberOfSets: 3, validUntil: '2027-01-12', specialTerms: 'Other.' }, { snapshot: buildClientQuoteSnapshot(quote, 'en'), lang: 'en' });
    const lines = d.map((x) => differenceText(x, t, true));
    expect(lines).toContain('Accepted: Old Mill. Your quote says Harbor Hall.');
    expect(lines).toContain('Accepted: valid until Jan 10. Your quote says valid until Jan 12.');
    expect(lines).toContain('Accepted with the terms the client read. Your quote has other terms.');
    expect(lines.some((l) => /2 sets.*3 sets/.test(l))).toBe(true);
  });

  it('the gig takes the accepted place before it is confirmed', async () => {
    accepted();
    await gigFromAcceptedQuote(Q);
    expect(tables.rows.events[0]).toMatchObject({ venue_name: 'Old Mill', venue: 'Old Mill', venue_city: 'Beacon, NY', venue_address: null });
  });

  it('only the city changed after their yes: the gig keeps its street; with the street too, it takes the one they accepted', async () => {
    accepted();
    Object.assign(tables.rows.quotes[0], { venue_name: 'Old Mill', venue_city: 'Hudson, NY', venue_address: '1 Mill Rd' });
    Object.assign(tables.rows.events[0], { venue_name: 'Old Mill', venue: 'Old Mill', venue_city: 'Hudson, NY', venue_address: '1 Mill Rd' });
    await gigFromAcceptedQuote(Q);
    expect(tables.rows.events[0]).toMatchObject({ venue_name: 'Old Mill', venue_city: 'Beacon, NY', venue_address: '1 Mill Rd' });
    Object.assign(tables.rows.quotes[0], { responded_at: '2026-11-13T10:00:00Z', venue_address: '9 Grand St', presentation: { acceptedAs: { at: '2026-11-13T10:00:00+00:00', was: { venue_city: 'Beacon, NY', venue_address: '1 Mill Rd' } } } });
    Object.assign(tables.rows.events[0], { venue_city: 'Hudson, NY', venue_address: '9 Grand St' });
    await gigFromAcceptedQuote(Q);
    expect(tables.rows.events[0]).toMatchObject({ venue_name: 'Old Mill', venue_city: 'Beacon, NY', venue_address: '1 Mill Rd' });
  });

  it('also from the gig’s own page, and with the deposit', async () => {
    accepted();
    tables.rpc.mockImplementation(async (fn: string) => ({ data: fn === 'bw_event_confirm_as_gig' ? { event_id: GIG, confirmed: true, event_type: 'gig' } : { event_id: GIG, received: true, confirmed: true }, error: null }));
    await confirmQuoteEventAsGig({ eventId: GIG });
    expect(tables.rows.events[0].venue_name).toBe('Old Mill');
    Object.assign(tables.rows.events[0], { venue_name: 'Harbor Hall', venue: 'Harbor Hall' });
    await recordQuoteDeposit(Q, { method: 'cash' });
    expect(tables.rows.events[0].venue_name).toBe('Old Mill');
  });

  it('a yes the admin recorded (by phone) is a yes to the quote as it is', async () => {
    accepted('admin-1');
    await gigFromAcceptedQuote(Q);
    expect(tables.rows.events[0].venue_name).toBe('Harbor Hall');
  });

  it('a gig already confirmed, or moved on its own, keeps its place', async () => {
    accepted();
    tables.rows.events[0].status = 'confirmed';
    await gigFromAcceptedQuote(Q);
    expect(tables.rows.events[0].venue_name).toBe('Harbor Hall');
    accepted();
    Object.assign(tables.rows.events[0], { venue_name: 'Pier 4', venue: 'Pier 4' });
    await gigFromAcceptedQuote(Q);
    expect(tables.rows.events[0].venue_name).toBe('Pier 4');
  });
});
