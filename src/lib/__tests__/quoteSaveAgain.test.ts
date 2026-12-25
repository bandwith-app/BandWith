/**
 * Offline study, Dec 24: the signal went while a quote was being saved. The server had it, the app
 * said "Quote not saved", and Save again made a second quote: two numbers, two dates on the calendar.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, error: null as unknown }));
const svc = vi.hoisted(() => ({ save: vi.fn(), sync: vi.fn(), hold: vi.fn() }));
vi.mock('@/lib/supabase', () => {
  const chain: Record<string, unknown> = {};
  Object.assign(chain, { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: db.row, error: db.error }) });
  return { supabase: { from: () => chain }, isDemoMode: false };
});
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  saveQuoteWithLineup: svc.save,
  syncQuoteHoldEvent: svc.sync,
  holdQuoteDate: svc.hold,
}));

import appSource from '@/app/AuthenticatedApp.tsx?raw';
import { appMusiciansToDb, appQuoteToDbRecord } from '@/lib/services/quotes';
import { finishEarlierQuoteSave, isSavedAlready, QuoteChangedSince, withThisTry } from '../quoteSaveAgain';

const ID = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';
const stored = (over = {}) => ({
  id: ID, band_id: 'b1', quote_number: 'Q-2026-0005', status: 'draft', client_name: 'Emma Parker', event_name: 'Year-End Gala',
  event_date: '2027-02-14', base_fee: 4700, converted_to_event_id: GIG, created_at: '2026-12-24T18:45:50Z', updated_at: '2026-12-24T18:46:00Z', musicians: [], ...over,
});
const typed = (over = {}) => ({
  clientName: 'Emma Parker', eventName: 'Year-End Gala', eventDate: '2027-02-14', baseFee: 4700, total: 4700,
  musicians: [{ id: 'm1', userId: '44444444-4444-4444-8444-444444444444', name: 'Marta', instrument: 'Drums', fee: 250 }], ...over,
}) as never;

beforeEach(() => {
  db.row = stored();
  db.error = null;
  svc.save.mockReset().mockImplementation(async () => ({ data: stored(), lineup: null, error: null }));
  svc.sync.mockReset().mockResolvedValue({ data: GIG, error: null });
  svc.hold.mockReset().mockResolvedValue({ data: 'new-gig', error: null });
});

describe('Save again after an answer that was lost', () => {
  it('the quote is there: the same one, with its number and its date, and the musicians it was missing', async () => {
    const r = await finishEarlierQuoteSave(ID, typed(), 'b1');
    expect(r).toMatchObject({ quote: { quote_number: 'Q-2026-0005' }, eventId: GIG, miss: null });
    expect(svc.save.mock.calls[0][0]).toBe(ID);
    expect(svc.save.mock.calls[0][2].musicians).toHaveLength(1);
    expect(svc.hold).not.toHaveBeenCalled();
  });

  it('what was changed between the two taps is saved', async () => {
    await finishEarlierQuoteSave(ID, typed({ clientName: 'Emma Stone Parker' }), 'b1');
    expect(svc.save.mock.calls[0][1]).toMatchObject({ client_name: 'Emma Stone Parker' });
    expect(svc.sync.mock.calls[0][1]).toMatchObject({ clientName: 'Emma Stone Parker' });
  });

  it('it never got there: saved as new', async () => {
    db.row = null;
    expect(await finishEarlierQuoteSave(ID, typed(), 'b1')).toEqual({ quote: null, error: null });
    expect(svc.save).not.toHaveBeenCalled();
  });

  it('still no answer: not known, so nothing is made', async () => {
    db.row = null;
    db.error = { message: 'TypeError: Failed to fetch', code: '' };
    const r = await finishEarlierQuoteSave(ID, typed(), 'b1');
    expect(r.quote).toBeNull();
    expect(r.error).toBeTruthy();
  });

  it('its date was not held the first time: held now, once', async () => {
    db.row = stored({ converted_to_event_id: null });
    svc.sync.mockResolvedValue({ data: null, error: null });
    expect(await finishEarlierQuoteSave(ID, typed(), 'b1')).toMatchObject({ eventId: 'new-gig', miss: null });
    expect(svc.hold).toHaveBeenCalledTimes(1);
  });

  it('sent meanwhile: left as it is, and what is typed here is not told as saved', async () => {
    db.row = stored({ status: 'sent' });
    const r = await finishEarlierQuoteSave(ID, typed(), 'b1');
    expect(r.quote).toBeNull();
    expect(r.error).toBeInstanceOf(QuoteChangedSince);
    expect((r.error as QuoteChangedSince).number).toBe('Q-2026-0005');
    expect(svc.save).not.toHaveBeenCalled();
  });

  it('edited from the Quotes list after the save that got no answer: an old draft does not replace it', async () => {
    db.row = stored({ created_at: '2026-12-24T18:30:00Z', updated_at: '2026-12-24T18:51:00Z' });
    const r = await finishEarlierQuoteSave(ID, typed(), 'b1');
    expect(r.error).toBeInstanceOf(QuoteChangedSince);
    expect(svc.save).not.toHaveBeenCalled();
  });

  it('its musicians did not make it: this device\'s own change is not taken for somebody else\'s', async () => {
    const id = '55555555-5555-4555-8555-555555555555';
    db.row = stored({ id, created_at: '2026-12-24T18:46:00Z' });
    svc.save.mockResolvedValueOnce({ data: stored({ id, updated_at: '2026-12-24T19:10:00Z' }), lineupError: new Error('no answer'), error: null });
    expect((await finishEarlierQuoteSave(id, typed(), 'b1')).error).toBeTruthy();
    db.row = stored({ id, created_at: '2026-12-24T18:46:00Z', updated_at: '2026-12-24T19:10:00Z' });
    expect((await finishEarlierQuoteSave(id, typed(), 'b1')).quote).toBeTruthy();
  });

  /** The row as the database gives it back for what was sent. */
  const storedAs = (q: never, over = {}) => ({
    ...stored(), ...appQuoteToDbRecord(q, 'b1'), id: ID, quote_number: 'Q-2026-0005', created_at: '2026-12-24T18:30:00Z', updated_at: '2026-12-24T18:51:00Z',
    event_time_start: '20:00:00', base_fee: '4700.00', converted_to_event_id: GIG, musicians: appMusiciansToDb((q as { musicians: never }).musicians), ...over,
  });
  const second = typed({ clientName: 'Emma Stone Parker', eventTimeStart: '20:00', notes: 'Load-in by the back door', customItems: [{ id: 'x', name: 'Extra set', price: 300 }] });
  it('saved twice, both answers lost: the third save is still this quote\'s own, also after the app was closed', async () => {
    db.row = storedAs(second);
    const third = { ...(typed({ clientName: 'Emma Stone Parker', baseFee: 4900 }) as object), sentBefore: [typed(), second] } as never;
    expect(await finishEarlierQuoteSave(ID, third, 'b1')).toMatchObject({ quote: { quote_number: 'Q-2026-0005' }, error: null });
    // The musicians never made it: still mine.
    db.row = storedAs(second, { musicians: [] });
    expect((await finishEarlierQuoteSave(ID, third, 'b1')).error).toBeNull();
    // Sent with no country: the database puts its own.
    const nowhere = { ...(second as object), venueCountry: '' } as never;
    db.row = storedAs(second, { venue_country: 'IT' });
    expect((await finishEarlierQuoteSave(ID, { ...(third as object), sentBefore: [nowhere] } as never, 'b1')).error).toBeNull();
  });
  it('pressed again and again with no signal: the try that landed is still among them', () => {
    let sent: object[] = withThisTry([], { clientName: 'Emma', updatedAt: '1' });
    for (let i = 0; i < 12; i++) sent = withThisTry(sent, { clientName: 'Emma Stone', updatedAt: `t${i}`, createdAt: `c${i}` });
    expect(sent).toMatchObject([{ clientName: 'Emma' }, { clientName: 'Emma Stone' }]);
  });
  it('the same, but another admin changed the client or the musicians since: left alone', async () => {
    const third = { ...(second as object), sentBefore: [typed(), second] } as never;
    db.row = storedAs(second, { client_name: 'Emma P.' });
    expect((await finishEarlierQuoteSave(ID, third, 'b1')).error).toBeInstanceOf(QuoteChangedSince);
    db.row = storedAs(second, { musicians: [{ name: 'Leo', instrument: 'Bass', fee: 200 }] });
    expect((await finishEarlierQuoteSave(ID, third, 'b1')).error).toBeInstanceOf(QuoteChangedSince);
    expect(svc.save).not.toHaveBeenCalled();
  });
  it('another band\'s quote (the band was changed with it open): never written over', async () => {
    const r = await finishEarlierQuoteSave(ID, typed(), 'b2');
    expect(r.error).toBeInstanceOf(QuoteChangedSince);
    expect(svc.save).not.toHaveBeenCalled();
  });

  it('its gig was confirmed by hand: that gig is its date', async () => {
    svc.sync.mockResolvedValue({ data: null, error: null });
    svc.hold.mockResolvedValue({ data: null, error: null });
    expect(await finishEarlierQuoteSave(ID, typed(), 'b1')).toMatchObject({ eventId: GIG, miss: null });
  });

  it('written for a gig already on the calendar: that gig is not touched', async () => {
    expect(await finishEarlierQuoteSave(ID, typed({ eventId: GIG }), 'b1')).toMatchObject({ eventId: GIG, miss: null });
    expect(svc.sync).not.toHaveBeenCalled();
  });
});

it('tells "already there" from any other refusal', () => {
  expect(isSavedAlready({ code: '23505', message: 'duplicate key value violates unique constraint "quotes_pkey"' })).toBe(true);
  expect(isSavedAlready({ code: '23505', message: 'duplicate key value violates unique constraint "quotes_band_id_quote_number_key"' })).toBe(false);
  expect(isSavedAlready({ message: 'Failed to fetch' })).toBe(false);
});

it('the app looks for the earlier save before it holds a date or makes a quote, and saves with that id', () => {
  const body = appSource.slice(appSource.indexOf('const saveNewQuote'), appSource.indexOf('const handleLinkedQuoteSave'));
  const looks = body.indexOf('await finishEarlierQuoteSave(q.saveId');
  expect(looks).toBeGreaterThan(0);
  expect(looks).toBeLessThan(body.indexOf('await holdNewQuoteDate('));
  expect(body).toContain('q.saveId ? { id: q.saveId } : {}');
  // The gig of this save goes when the quote already has its own.
  expect(body).toContain('?.(saved && !savedBefore)');
});
