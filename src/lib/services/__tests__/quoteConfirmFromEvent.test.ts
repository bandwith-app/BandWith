/**
 * Codex delta 12-17 (H8, rev 2 #3 #8): "Confirm as Gig" on a quote's date in
 * Event Detail. One server step (bw_event_confirm_as_gig, 264): the app no
 * longer reads the quote and then writes the date in two requests (an
 * acceptance landing between them left the gig at the old fee, and a second
 * write after the confirm could bring a cancelled date back or report a
 * failure after the confirm). Its answer must name this date, confirmed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (fn: string, args: unknown) => rpc(fn, args), from: (t: string) => from(t) },
  getSafeUser: async () => ({ data: { user: null } }),
}));

import { confirmQuoteEventAsGig } from '../quotes';

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
});

describe('Confirm as Gig from Event Detail (Codex delta 12-17 H8)', () => {
  it('is one server call, and nothing else touches the date or the quote', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e1', confirmed: true, event_type: 'wedding', quote_id: 'q1' }, error: null });
    const r = await confirmQuoteEventAsGig({ eventId: 'e1' });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('bw_event_confirm_as_gig', { p_event_id: 'e1' });
    expect(from).not.toHaveBeenCalled();
    expect(r.eventType).toBe('wedding');
  });

  it('a date the server did not confirm (cancelled meanwhile) is an error, not a gig', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e1', confirmed: false, event_type: 'gig' }, error: null });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1' })).rejects.toThrow();
    expect(from).not.toHaveBeenCalled();
  });

  it('an answer about another date is an error', async () => {
    rpc.mockResolvedValue({ data: { event_id: 'e2', confirmed: true, event_type: 'gig' }, error: null });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1' })).rejects.toThrow();
  });

  it('a failed call throws before anything else', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(confirmQuoteEventAsGig({ eventId: 'e1' })).rejects.toThrow('offline');
    expect(from).not.toHaveBeenCalled();
  });
});
