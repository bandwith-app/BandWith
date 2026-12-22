import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ listener: null as null | ((e: string, s: { user?: { id: string } } | null) => void) }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (e: string, s: { user?: { id: string } } | null) => void) => {
        h.listener = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
  },
}));

import { clearAllQuoteConfirmFailed, isQuoteConfirmFailed, markQuoteConfirmFailed, noteQuoteGigStatus } from '../quoteConfirmFailures';

beforeEach(() => clearAllQuoteConfirmFailed());

describe('quoteConfirmFailures (round 2, L-2)', () => {
  it('another account signing in forgets the failures; the same account does not', () => {
    h.listener!('INITIAL_SESSION', { user: { id: 'u1' } });
    markQuoteConfirmFailed('q1');
    h.listener!('TOKEN_REFRESHED', { user: { id: 'u1' } });
    expect(isQuoteConfirmFailed('q1')).toBe(true);
    h.listener!('SIGNED_IN', { user: { id: 'u2' } });
    expect(isQuoteConfirmFailed('q1')).toBe(false);
    markQuoteConfirmFailed('q2');
    h.listener!('SIGNED_OUT', null);
    expect(isQuoteConfirmFailed('q2')).toBe(false);
  });

  it('a gig read that shows confirmed or completed clears; tentative or cancelled does not', () => {
    markQuoteConfirmFailed('q1');
    noteQuoteGigStatus('q1', 'tentative');
    noteQuoteGigStatus('q1', 'cancelled');
    expect(isQuoteConfirmFailed('q1')).toBe(true);
    noteQuoteGigStatus('q1', 'Confirmed');
    expect(isQuoteConfirmFailed('q1')).toBe(false);
    markQuoteConfirmFailed('q1');
    noteQuoteGigStatus('q1', 'completed');
    expect(isQuoteConfirmFailed('q1')).toBe(false);
  });
});
