/**
 * The quote journey, Q7 (Dec 26): the app was open when the client accepted. "Open the quote" on
 * the lime card (or a push) opened the quote as it was held on the device: "Discussing" on top,
 * "You replied, no answer yet" in the list, and no way to make the gig. Whatever opens it, and
 * with the page already open, the hero, the list and the main button say the same thing.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });
const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({ getQuote: vi.fn(), state: vi.fn(), signals: vi.fn() }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: { message: 'no' } }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), getQuote: mocks.getQuote }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: async () => ({ data: null, error: null }),
}));
vi.mock('@/lib/services/quoteSignals', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quoteSignals')>()), getQuoteSignals: mocks.signals }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Test Pair' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';

const at = (min: number) => new Date(Date.UTC(2026, 11, 26, 7, min)).toISOString();
const row = (status: string, min = 6) => ({
  id: QUOTE, band_id: BAND, quote_number: 'Q-2026-0004', status, client_name: 'Rachel Kim', client_email: 'rachel@example.com',
  event_name: 'Harborview Dinner', event_date: '2099-01-23', currency: 'USD', total: 768, musicians: [], updated_at: at(min),
}) as unknown as DbQuote;
const link = (status: 'discussing' | 'accepted', actor: string | null = null) => ({
  data: {
    link: { id: 'l1', quote_id: QUOTE, token: 'b'.repeat(64), lang: 'en', status, version: 2, revoked_at: null, ...(status === 'accepted' ? { accepted_version: 2, accepted_name: 'Rachel Kim', responded_at: at(7) } : {}) },
    activity: [
      { id: 'a1', kind: 'sent', body: null, channel: 'copy', version: 2, created_at: at(1), actor_id: 'admin' },
      { id: 'a2', kind: 'client_message', body: 'Could we do the 23rd?', channel: null, version: 2, created_at: at(5), actor_id: null },
      { id: 'a3', kind: 'band_reply', body: 'Yes.', channel: null, version: 2, created_at: at(6), actor_id: 'admin' },
      ...(status === 'accepted' ? [{ id: 'a4', kind: 'accepted', body: 'Rachel Kim', channel: null, version: 2, created_at: at(7), actor_id: actor }] : []),
    ],
  },
  error: null,
});
const replied = { [QUOTE]: { replied: true, question: null, changed: false, toldAt: at(1) } };

beforeEach(() => {
  mocks.signals.mockResolvedValue(replied);
  mocks.state.mockResolvedValue(link('accepted'));
  mocks.getQuote.mockResolvedValue({ data: row('accepted', 7), error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onQuotesChanged = vi.fn();
const view = (props: Record<string, unknown>) => (
  <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row('negotiating')]} onShowToast={vi.fn()} onQuotesChanged={onQuotesChanged} onFocusConsumed={vi.fn()} onOpenEvent={vi.fn()} {...props} />
);
const sayAccepted = async () => {
  await waitFor(() => expect(screen.getByTestId('quote-main-action').textContent).toMatch(/gig/i), { timeout: 10_000 });
  expect(screen.getByTestId('quote-state').textContent).toBe('Accepted, no gig yet');
  expect(document.body.textContent).not.toContain('Discussing');
  expect(document.querySelector(`[data-quote-state="replied"]`)).toBeNull();
};

describe('the client said yes while the app was open', () => {
  it('opened from the card or a push: the quote held on the device is the old one, the page is not', async () => {
    render(view({ focusQuoteId: QUOTE, focusAskedAt: 1 }));
    await sayAccepted();
    // The Calendar and Home read again too.
    expect(onQuotesChanged).toHaveBeenCalled();
  });

  it('the row not back yet, or not readable: what the client wrote on their page wins', async () => {
    mocks.getQuote.mockResolvedValue({ data: row('negotiating'), error: null });
    const { rerender } = render(view({ focusQuoteId: QUOTE, focusAskedAt: 1 }));
    await sayAccepted();
    // A list read just before the answer comes in after it.
    rerender(view({ realQuotes: [row('negotiating')] }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    await sayAccepted();
    cleanup();
    mocks.getQuote.mockResolvedValue({ data: null, error: { message: 'offline' } });
    render(view({ focusQuoteId: QUOTE, focusAskedAt: 1 }));
    await sayAccepted();
  });

  it('the page already open when the notice comes in: at once, not at the next look', async () => {
    mocks.state.mockResolvedValue(link('discussing'));
    const { rerender } = render(view({ focusQuoteId: QUOTE, focusAskedAt: 1, newsKey: 'n1' }));
    await waitFor(() => expect(screen.getByTestId('quote-state').textContent).toBe('You replied, no answer yet'), { timeout: 10_000 });
    mocks.state.mockResolvedValue(link('accepted'));
    rerender(view({ newsKey: 'n2', realQuotes: [row('accepted', 7)] }));
    await sayAccepted();
  });

  it('a yes recorded by an admin and taken back: the row wins', async () => {
    mocks.state.mockResolvedValue(link('accepted', 'admin'));
    mocks.getQuote.mockResolvedValue({ data: row('negotiating', 9), error: null });
    const { rerender } = render(view({ focusQuoteId: QUOTE, focusAskedAt: 1 }));
    await screen.findByTestId('quote-state', undefined, { timeout: 10_000 });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    mocks.state.mockResolvedValue(link('discussing'));
    rerender(view({ newsKey: 'n3', realQuotes: [row('negotiating', 9)] }));
    await waitFor(() => expect(screen.getByTestId('quote-state').textContent).toBe('You replied, no answer yet'), { timeout: 10_000 });
    expect(document.body.textContent).toContain('Discussing');
  });
});
