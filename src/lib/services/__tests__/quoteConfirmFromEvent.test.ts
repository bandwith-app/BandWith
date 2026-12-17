/**
 * Codex delta 12-17 (H8): "Confirm as Gig" on a quote's date in Event Detail.
 * A $2,000 date on hold whose client accepted a $2,500 option must become a
 * gig at $2,500: the accepted quote goes through the shared step
 * (bw_quote_confirm_gig, which copies the accepted total and currency and
 * only acts on a date still tentative) before anything else touches the event.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: string[] = [];
const rpc = vi.fn();
let quotes: Array<{ id: string; status: string }> = [];
let quoteFilter = '';

const chain = (table: string) => {
  let op = 'select';
  const q: any = {
    select: () => q,
    update: () => {
      op = 'update';
      return q;
    },
    eq: () => q,
    or: (f: string) => {
      if (table === 'quotes' && op === 'select') quoteFilter = f;
      return q;
    },
    then: (res: (v: unknown) => void) => {
      calls.push(`${table}.${op}`);
      res(table === 'quotes' && op === 'select' ? { data: quotes, error: null } : { data: null, error: null });
    },
  };
  return q;
};

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => {
      calls.push(`rpc.${fn}`);
      return rpc(fn, args);
    },
    from: (t: string) => chain(t),
  },
  getSafeUser: async () => ({ data: { user: null } }),
}));

import { confirmQuoteEventAsGig } from '../quotes';

beforeEach(() => {
  calls.length = 0;
  quoteFilter = '';
  rpc.mockReset();
  rpc.mockResolvedValue({ data: { event_id: 'e1', confirmed: true }, error: null });
});

describe('Confirm as Gig from Event Detail (Codex delta 12-17 H8)', () => {
  it('an accepted quote is confirmed through bw_quote_confirm_gig first (its total and currency), and the quote is left as accepted', async () => {
    quotes = [{ id: 'q1', status: 'accepted' }];
    const r = await confirmQuoteEventAsGig({ eventId: 'e1', quoteId: 'q1', eventType: 'wedding' });
    expect(rpc).toHaveBeenCalledWith('bw_quote_confirm_gig', { p_quote_id: 'q1' });
    expect(calls).toEqual(['quotes.select', 'rpc.bw_quote_confirm_gig', 'events.update']);
    expect(quoteFilter).toBe('converted_to_event_id.eq.e1,id.eq.e1,id.eq.q1');
    expect(r.eventType).toBe('wedding');
  });

  it('a date with no accepted quote is confirmed as before, its quote marked accepted', async () => {
    quotes = [{ id: 'q1', status: 'sent' }];
    const r = await confirmQuoteEventAsGig({ eventId: 'e1', eventType: 'quote' });
    expect(rpc).not.toHaveBeenCalled();
    expect(calls).toEqual(['quotes.select', 'events.update', 'quotes.update']);
    expect(r.eventType).toBe('gig');
  });

  it('a failed confirm step stops before the event is touched', async () => {
    quotes = [{ id: 'q1', status: 'ACCEPTED' }];
    rpc.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1', quoteId: 'q1' })).rejects.toThrow('offline');
    expect(calls).toEqual(['quotes.select', 'rpc.bw_quote_confirm_gig']);
  });
});
