/**
 * Feedback 12-20 #143: the admin's answer reaches the client's page through
 * bw_quote_link_set_outcome. Its failure was only logged; now it comes back
 * (pageError), so the app can tell the admin.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRpc = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: (fn: string, args: unknown) => mockRpc(fn, args), from: vi.fn() },
  getSafeUser: vi.fn(),
}));

import * as quotes from '../quotes';

const QUOTE = '22222222-2222-4222-8222-222222222222';
beforeEach(() => mockRpc.mockReset());

describe('recordOutcomeOnClientLink', () => {
  it('returns the error when the page was not updated', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'connection lost' } });
    const err = await quotes.recordOutcomeOnClientLink(QUOTE, 'declined', 'Booked another band');
    expect(err).toBeInstanceOf(Error);
    expect(err?.message).toBe('connection lost');
    expect(mockRpc).toHaveBeenCalledWith('bw_quote_link_set_outcome', { p_quote_id: QUOTE, p_outcome: 'declined', p_reason: 'Booked another band' });
  });

  it('null when updated, or when the quote has no client page (the function returns null)', async () => {
    mockRpc.mockResolvedValue({ data: 'declined', error: null });
    expect(await quotes.recordOutcomeOnClientLink(QUOTE, 'declined')).toBeNull();
    mockRpc.mockResolvedValue({ data: null, error: null });
    expect(await quotes.recordOutcomeOnClientLink(QUOTE, 'accepted')).toBeNull();
  });
});
