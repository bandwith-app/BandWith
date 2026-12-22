/**
 * Feedback 12-20 #143: the admin's answer reaches the client's page through
 * bw_quote_link_set_outcome. Its failure was only logged; now it comes back
 * (pageError), so the app can tell the admin.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockRpc = vi.fn();
const mockStatus = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (fn: string, args: unknown) => mockRpc(fn, args),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockStatus() }) }) }),
  },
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

describe('retryOutcomeOnClientLink (review L14)', () => {
  it('the answer changed meanwhile: nothing is written', async () => {
    mockStatus.mockResolvedValue({ data: { status: 'accepted' }, error: null });
    expect(await quotes.retryOutcomeOnClientLink(QUOTE, 'declined')).toBe('changed');
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('still the same answer: the page is updated', async () => {
    mockStatus.mockResolvedValue({ data: { status: 'declined' }, error: null });
    mockRpc.mockResolvedValue({ data: 'declined', error: null });
    expect(await quotes.retryOutcomeOnClientLink(QUOTE, 'declined')).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith('bw_quote_link_set_outcome', { p_quote_id: QUOTE, p_outcome: 'declined', p_reason: null });
  });

  it('review 2 L-e: a declined quote keeps its reason on the retry', async () => {
    mockStatus.mockResolvedValue({ data: { status: 'declined', rejection_reason: 'Booked another band' }, error: null });
    mockRpc.mockResolvedValue({ data: 'declined', error: null });
    expect(await quotes.retryOutcomeOnClientLink(QUOTE, 'declined')).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith('bw_quote_link_set_outcome', { p_quote_id: QUOTE, p_outcome: 'declined', p_reason: 'Booked another band' });
  });

  it('the answer could not be read: the error, nothing written', async () => {
    mockStatus.mockResolvedValue({ data: null, error: { message: 'connection lost' } });
    const err = await quotes.retryOutcomeOnClientLink(QUOTE, 'accepted');
    expect(err).toBeInstanceOf(Error);
    expect(mockRpc).not.toHaveBeenCalled();
  });
});
