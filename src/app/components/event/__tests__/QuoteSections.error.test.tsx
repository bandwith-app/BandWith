import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

/** 316 (review of 12-21): the gig's quote card printed the server's own words when its quote failed to load. */
const reply = vi.hoisted(() => ({ current: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/supabase', () => {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit']) q[m] = () => q;
  q.then = (f: (r: unknown) => unknown) => Promise.resolve(reply.current).then(f);
  return { supabase: { from: () => q } };
});

import { useLinkedQuote } from '../QuoteSections';

describe('useLinkedQuote', () => {
  it.each([
    ['42501', 'permission denied for table quotes', 'Couldn’t load the quote. Only band admins can do this.'],
    [undefined, 'TypeError: Failed to fetch', 'Couldn’t load the quote. Check your connection and try again.'],
  ])('says a failed read in words (%s)', async (code, message, said) => {
    reply.current = { data: null, error: { code, message } };
    const { result } = renderHook(() => useLinkedQuote('ev-1', undefined, true));
    await waitFor(() => expect(result.current.error).toBe(said));
  });
});
