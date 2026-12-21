/**
 * Dec 20 feedback on the quotes list:
 * 158 "Mark as sent" says so ("Marked as sent · Undo"), the quote stays open as Sent,
 *     and Undo puts it back to Draft;
 * 159 a notification about a quote that is gone says so, instead of opening the
 *     list in silence.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 60_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222158';
const GONE = '22222222-2222-4222-8222-222222222159';

const mocks = vi.hoisted(() => ({
  sendQuote: vi.fn(),
  updateQuote: vi.fn(),
  getQuote: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  sendQuote: mocks.sendQuote,
  updateQuote: mocks.updateQuote,
  getQuote: mocks.getQuote,
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: vi.fn() }));
vi.mock('@/lib/appToast', () => ({ showAppToast: mocks.toast, APP_TOAST_EVENT: 'bw:toast' }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onSend: (q: any) => void }) => (
    <div data-testid="detail" data-status={p.quote.status}>
      <button type="button" onClick={() => p.onSend(p.quote)}>
        Mark as sent
      </button>
    </div>
  ),
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';

const row = {
  id: QUOTE, band_id: BAND, quote_number: 'Q-2026-0021', status: 'draft', client_name: 'Emma Parker',
  client_email: 'emma@example.com', event_name: 'Year-End Gala', event_date: '2026-12-31',
  currency: 'USD', total: 4700, musicians: [],
} as unknown as DbQuote;

beforeEach(() => {
  mocks.sendQuote.mockReset();
  mocks.updateQuote.mockReset();
  mocks.getQuote.mockReset();
  mocks.toast.mockReset();
});
afterEach(cleanup);

describe('158 · "Mark as sent" says so, with Undo', () => {
  it('stays open as Sent, "Marked as sent · Undo", and Undo puts it back to Draft', async () => {
    mocks.sendQuote.mockResolvedValue({ data: { ...row, status: 'sent', sent_at: '2026-12-21T17:00:00Z' }, error: null });
    mocks.updateQuote.mockResolvedValue({ data: { ...row, status: 'draft', sent_at: null }, error: null });
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith('Marked as sent', 'success', expect.objectContaining({ label: 'Undo' })));
    expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('SENT');
    const undo = mocks.toast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await undo.onClick();
    });
    expect(mocks.updateQuote).toHaveBeenCalledWith(QUOTE, expect.objectContaining({ status: 'draft', sent_at: null }));
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('DRAFT'));
  });
});

describe('159 · a quote that is gone says so', () => {
  it('a notification about a deleted quote: "This quote was deleted.", with See all quotes', async () => {
    mocks.getQuote.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } });
    const onFocusConsumed = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={GONE} onFocusConsumed={onFocusConsumed} />);
    expect(await screen.findByText('This quote was deleted.')).toBeTruthy();
    expect(onFocusConsumed).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'See all quotes' }));
    await waitFor(() => expect(screen.queryByText('This quote was deleted.')).toBeNull());
  });

  it('it couldn’t be read: says so with Try again, not "deleted"', async () => {
    mocks.getQuote.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={GONE} onFocusConsumed={vi.fn()} />);
    expect(await screen.findByText('Couldn’t open this quote')).toBeTruthy();
    expect(screen.queryByText('This quote was deleted.')).toBeNull();
  });
});
