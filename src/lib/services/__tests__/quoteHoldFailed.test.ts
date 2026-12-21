/**
 * Review 12-20 (3) M3: a hold attempt that errors (the sync of the gig on hold, or the hold of
 * the date) is remembered per quote on this device, so the quote's next save tries again; a
 * hold that works clears it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ error: null as null | { message: string }, events: [] as { id: string }[], updateError: null as null | { message: string }, found: null as null | { id: string }[], stored: { converted_to_event_id: null, status: 'draft' } as any }));
vi.mock('@/lib/supabase', () => {
  const make = (table: string) => {
    let one = false;
    let updating = false;
    const chain: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') return (res: (v: unknown) => void) => {
          const error = h.error || (updating && table === 'events' ? h.updateError : null);
          res(error ? { data: null, error } : { data: one ? h.stored : table === 'events' ? (updating && h.found) || h.events : [h.stored], error: null });
        };
        if (prop === 'maybeSingle') return () => { one = true; return chain; };
        if (prop === 'update') return () => { updating = true; return chain; };
        return () => chain;
      },
    });
    return chain;
  };
  return { supabase: { from: (table: string) => make(table), rpc: vi.fn() }, getSafeUser: vi.fn() };
});
vi.mock('../events', async (orig) => ({
  ...(await orig<typeof import('../events')>()),
  createEvent: vi.fn().mockResolvedValue({ data: { id: '33333333-3333-4333-8333-333333333333' }, error: null }),
}));

import { createEvent } from '../events';
import { deleteQuote, holdQuoteDate, syncQuoteHoldEvent } from '../quotes';
import { markHoldIfEventMissing, markQuoteHoldFailed, quoteHoldFailed } from '@/lib/quoteHoldFailed';

const ID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  localStorage.clear();
  h.error = null;
  h.updateError = null;
  h.events = [];
  h.found = null;
  h.stored = { converted_to_event_id: null, status: 'draft' };
  vi.mocked(createEvent).mockClear();
});

describe('review 3 M3: the failed hold is remembered', () => {
  it('review 4 M2: a syncQuoteHoldEvent error does NOT set the flag (the event exists)', async () => {
    h.error = { message: 'offline' };
    const r = await syncQuoteHoldEvent(ID, { eventDate: '2027-02-14' } as any);
    expect(r.error).toBeTruthy();
    expect(quoteHoldFailed(ID)).toBe(false);
  });

  it('review 4 M2: holdQuoteDate with nothing to hold (already linked) clears a stale flag', async () => {
    markQuoteHoldFailed(ID);
    h.stored = { converted_to_event_id: '33333333-3333-4333-8333-333333333333', status: 'draft' };
    const r = await holdQuoteDate(ID, 'band', { eventDate: '2027-02-14' } as any);
    expect(r).toEqual({ data: null, error: null });
    expect(quoteHoldFailed(ID)).toBe(false);
  });

  it('review 6 M1: a failed sync says whether it had found the gig (an old one linked only by quote_id)', async () => {
    h.events = [{ id: '33333333-3333-4333-8333-333333333333' }];
    h.updateError = { message: 'offline' };
    const found = await syncQuoteHoldEvent(ID, { eventDate: '2027-02-14' } as any);
    expect(found.error).toBeTruthy();
    expect(found.gigFound).toBe(true);
    h.error = { message: 'offline' };
    expect((await syncQuoteHoldEvent(ID, { eventDate: '2027-02-14' } as any)).gigFound).toBe(false);
  });

  it('review 6 M1: a gig linked only by quote_id already has the date: no second one is made', async () => {
    markQuoteHoldFailed(ID);
    h.events = [{ id: '33333333-3333-4333-8333-333333333333' }];
    const r = await holdQuoteDate(ID, 'band', { eventDate: '2027-02-14' } as any);
    expect(r).toEqual({ data: null, error: null });
    expect(createEvent).not.toHaveBeenCalled();
    expect(quoteHoldFailed(ID)).toBe(false);
  });

  it('review 4 L5: deleting the quote clears its flag', async () => {
    markQuoteHoldFailed(ID);
    h.stored = { converted_to_event_id: null, status: 'draft', id: ID };
    const r = await deleteQuote(ID);
    expect(r.error).toBeNull();
    expect(quoteHoldFailed(ID)).toBe(false);
  });

  it('review 4 M3: a dated quote saved without its gig is marked; one with a gig, or without a date, is not', () => {
    expect(markHoldIfEventMissing(ID, { createdEventId: null, quoteEventId: null, eventDate: '2027-02-14' })).toBe(true);
    expect(quoteHoldFailed(ID)).toBe(true);
    localStorage.clear();
    expect(markHoldIfEventMissing(ID, { createdEventId: 'e1', quoteEventId: null, eventDate: '2027-02-14' })).toBe(false);
    expect(markHoldIfEventMissing(ID, { createdEventId: null, quoteEventId: 'e2', eventDate: '2027-02-14' })).toBe(false);
    expect(markHoldIfEventMissing(ID, { createdEventId: null, quoteEventId: null, eventDate: null })).toBe(false);
    expect(quoteHoldFailed(ID)).toBe(false);
  });

  it('review M6: the reply of the gig’s insert is lost: the next save makes the same gig, not a second one', async () => {
    vi.mocked(createEvent).mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') } as any);
    expect((await holdQuoteDate(ID, 'band', { eventDate: '2027-02-14' } as any)).error).toBeTruthy();
    vi.mocked(createEvent).mockResolvedValueOnce({ data: null, error: Object.assign(new Error('duplicate key'), { code: '23505' }) } as any);
    h.found = [{ id: 'found' }];
    const again = await holdQuoteDate(ID, 'band', { eventDate: '2027-02-14' } as any);
    const [first, second] = vi.mocked(createEvent).mock.calls.map(([e]) => (e as any).id);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(again).toMatchObject({ data: first, error: null });
    expect(quoteHoldFailed(ID)).toBe(false);
  });

  it('a holdQuoteDate error sets it, and a hold that works clears it', async () => {
    h.error = { message: 'offline' };
    expect((await holdQuoteDate(ID, 'band', { eventDate: '2027-02-14' } as any)).error).toBeTruthy();
    expect(quoteHoldFailed(ID)).toBe(true);
    h.error = null;
    h.stored = { converted_to_event_id: null, status: 'draft' };
    const ok = await holdQuoteDate(ID, 'band', { eventDate: '2027-02-14' } as any);
    expect(ok.error).toBeNull();
    expect(quoteHoldFailed(ID)).toBe(false);
  });
});
