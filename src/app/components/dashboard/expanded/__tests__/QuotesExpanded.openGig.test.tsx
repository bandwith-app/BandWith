/**
 * Review 4 M2/L2: the list's Open gig prefers the id the sheet passes; with no id at all it
 * says so (a toast) instead of returning in silence.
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
  undo: vi.fn(),
  gigFromQuote: vi.fn(),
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
  undoQuoteSent: mocks.undo,
  gigFromAcceptedQuote: mocks.gigFromQuote,
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: vi.fn() }));
vi.mock('@/lib/appToast', () => ({ showAppToast: mocks.toast, APP_TOAST_EVENT: 'bw:toast' }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onSend: (q: any) => void; onCreateGig?: (q: any) => void; onOpenGig?: (q: any, id?: string) => void }) => (
    <div data-testid="detail" data-status={p.quote.status}>
      <button type="button" onClick={() => p.onSend(p.quote)}>
        Mark as sent
      </button>
      <button type="button" onClick={() => p.onCreateGig?.(p.quote)}>
        Confirm gig
      </button>
      <button type="button" onClick={() => p.onOpenGig?.(p.quote, 'evt-new')}>
        Open gig with id
      </button>
      <button type="button" onClick={() => p.onOpenGig?.(p.quote)}>
        Open gig without id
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
import { clearQuoteConfirmFailed, isQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';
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
  mocks.undo.mockReset();
  mocks.gigFromQuote.mockReset();
  mocks.toast.mockReset();
  clearQuoteConfirmFailed(QUOTE);
});
afterEach(cleanup);

describe('Review 4 · Open gig from the quote page', () => {
  const accepted = { ...row, status: 'accepted', converted_to_event_id: 'evt-old' } as unknown as DbQuote;
  it('prefers the id the sheet passes over the quote\'s own', async () => {
    const onOpenEvent = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[accepted]} onShowToast={vi.fn()} onOpenEvent={onOpenEvent} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open gig with id' }));
    expect(onOpenEvent).toHaveBeenCalledWith('evt-new');
  });

  it('no id anywhere: a toast says so, and the quote page stays open', async () => {
    const onOpenEvent = vi.fn();
    const onShowToast = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={onShowToast} onOpenEvent={onOpenEvent} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open gig without id' }));
    expect(onShowToast).toHaveBeenCalledWith('Could not find the gig. Refresh and try again.', 'error');
    expect(onOpenEvent).not.toHaveBeenCalled();
    expect(screen.getByTestId('detail')).toBeTruthy();
  });
});

describe('A gig from a notification over an open quote', () => {
  it('the quote waits beneath; asked for again, or on Back, it is in front', async () => {
    const pageInFrontRef: { current: boolean | string; left?: number } = { current: false };
    const view = (frontKey: number | undefined, focusQuoteId: string | null) => (
      <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} frontKey={frontKey} pageInFrontRef={pageInFrontRef} focusQuoteId={focusQuoteId} onFocusConsumed={vi.fn()} />
    );
    const { rerender, unmount } = render(view(1, QUOTE));
    await screen.findByTestId('detail');
    expect(pageInFrontRef.current).toBe(QUOTE);
    rerender(view(2, null));
    await waitFor(() => expect(screen.queryByTestId('detail')).toBeNull(), { timeout: 5000 });
    expect(pageInFrontRef.current).toBe(false);
    rerender(view(1, null));
    await screen.findByTestId('detail');
    rerender(view(3, null));
    await waitFor(() => expect(screen.queryByTestId('detail')).toBeNull(), { timeout: 5000 });
    rerender(view(3, QUOTE));
    await screen.findByTestId('detail');
    expect(pageInFrontRef.current).toBe(QUOTE);
    // Beneath, the page was there all along; once Quotes closes, whoever comes back opens the quote again.
    expect(pageInFrontRef.left).toBeUndefined();
    unmount();
    expect(pageInFrontRef.left).toBe(1);
  });
});
