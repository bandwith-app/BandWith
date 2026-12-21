/**
 * Review 12-20 (3) M3: a hold attempt that errors (the sync of the gig on hold, or the hold of
 * the date) is remembered per quote for the session, so the quote's next save tries again; a
 * hold that works clears it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ error: null as null | { message: string }, stored: { converted_to_event_id: null, status: 'draft' } as any }));
vi.mock('@/lib/supabase', () => {
  const make = () => {
    let one = false;
    const chain: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') return (res: (v: unknown) => void) => res(h.error ? { data: null, error: h.error } : { data: one ? h.stored : [h.stored], error: null });
        if (prop === 'maybeSingle') return () => { one = true; return chain; };
        return () => chain;
      },
    });
    return chain;
  };
  return { supabase: { from: () => make(), rpc: vi.fn() }, getSafeUser: vi.fn() };
});
vi.mock('../events', async (orig) => ({
  ...(await orig<typeof import('../events')>()),
  createEvent: vi.fn().mockResolvedValue({ data: { id: '33333333-3333-4333-8333-333333333333' }, error: null }),
}));

import { holdQuoteDate, syncQuoteHoldEvent } from '../quotes';
import { quoteHoldFailed } from '@/lib/quoteHoldFailed';

const ID = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
  sessionStorage.clear();
  h.error = null;
  h.stored = { converted_to_event_id: null, status: 'draft' };
});

describe('review 3 M3: the failed hold is remembered', () => {
  it('a syncQuoteHoldEvent error sets the flag', async () => {
    h.error = { message: 'offline' };
    const r = await syncQuoteHoldEvent(ID, { eventDate: '2027-02-14' } as any);
    expect(r.error).toBeTruthy();
    expect(quoteHoldFailed(ID)).toBe(true);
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
