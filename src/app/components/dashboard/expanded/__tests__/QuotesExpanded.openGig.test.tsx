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
  contract: vi.fn(),
}));
vi.mock('@/lib/services/contracts', async (orig) => ({ ...(await orig<object>()), eventContractState: mocks.contract }));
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
vi.mock('@/lib/appToast', () => ({ dismissAppToast: () => {}, showAppToast: mocks.toast, APP_TOAST_EVENT: 'bw:toast' }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: (p: { onCreate: (q: unknown) => void }) => (
    <div data-testid="editor">
      <button type="button" onClick={() => void p.onCreate({ eventName: 'Pier 40 Holiday Party' })}>
        Save new
      </button>
    </div>
  ),
}));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onSend: (q: any) => void; onCreateGig?: (q: any) => void; onOpenGig?: (q: any, id?: string) => void; onPrepareContract?: (q: any, id: string | null) => void }) => (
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
      <button type="button" onClick={() => p.onPrepareContract?.(p.quote, 'evt-new')}>
        Contract
      </button>
      <button type="button" onClick={() => p.onOpenGig?.(p.quote)}>
        Open gig without id
      </button>
    </div>
  ),
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({
  QuoteShareModal: (p: { onClose: () => void }) => (
    <div data-testid="share">
      <button type="button" onClick={p.onClose}>
        Close share
      </button>
    </div>
  ),
}));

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

// The third walk, S1.
describe('The contract from the quote page', () => {
  const show = () => {
    const ways = { onPrepareContract: vi.fn(), onOpenContract: vi.fn() };
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[{ ...row, status: 'accepted' } as unknown as DbQuote]} onShowToast={vi.fn()} {...ways} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    return ways;
  };
  it('the gig has one: it opens, no new one is filled in', async () => {
    mocks.contract.mockResolvedValue({ data: { signed: true, state: 'signed' }, error: null });
    const ways = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Contract' }));
    await waitFor(() => expect(ways.onOpenContract).toHaveBeenCalledWith('evt-new'));
    expect(ways.onPrepareContract).not.toHaveBeenCalled();
  });
  it('none yet: a new one, for the gig the page found', async () => {
    mocks.contract.mockResolvedValue({ data: null, error: null });
    const ways = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Contract' }));
    await waitFor(() => expect(ways.onPrepareContract).toHaveBeenCalledTimes(1));
    expect(ways.onPrepareContract.mock.calls[0][0]).toMatchObject({ eventId: 'evt-new' });
  });
});

describe('A gig from a notification over an open quote', () => {
  it('the quote waits beneath; asked for again, or on Back, it is in front', async () => {
    const pageInFrontRef: { current: boolean | string; left?: number } = { current: false };
    const view = (frontKey: number | undefined, focusQuoteId: string | null) => (
      <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} frontKey={frontKey} pageInFrontRef={pageInFrontRef} focusQuoteId={focusQuoteId} focusAskedAt={frontKey} onFocusConsumed={vi.fn()} />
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

  // Asked for over gig 1; gig 2 is tapped before the quote can open: once it can, it opens beneath gig 2.
  const slow = (askedAt = 1) => {
    const pageInFrontRef: { current: boolean | string; left?: number } = { current: false };
    const consumed = vi.fn();
    const view = (frontKey: number, realQuotes: DbQuote[] | null, focusQuoteId: string | null = QUOTE) => (
      <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={realQuotes} loading={!realQuotes} onShowToast={vi.fn()} frontKey={frontKey} pageInFrontRef={pageInFrontRef} focusQuoteId={focusQuoteId} focusAskedAt={askedAt} onFocusConsumed={consumed} />
    );
    return { pageInFrontRef, consumed, view };
  };

  it('a quote still waiting for the list when the gig came opens beneath it', async () => {
    const { pageInFrontRef, consumed, view } = slow();
    const { rerender } = render(view(1, null));
    rerender(view(2, null));
    rerender(view(2, [row]));
    await waitFor(() => expect(consumed).toHaveBeenCalled());
    rerender(view(2, [row], null));
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(pageInFrontRef.current).toBe(false);
    // Back from the gig.
    rerender(view(1, [row], null));
    await screen.findByTestId('detail');
    expect(pageInFrontRef.current).toBe(QUOTE);
  });

  it('asked for after the gig, it opens in front of it, however late the list is', async () => {
    const { pageInFrontRef, view } = slow(2);
    const { rerender } = render(view(2, null));
    rerender(view(2, [row]));
    await screen.findByTestId('detail');
    expect(pageInFrontRef.current).toBe(QUOTE);
    // That gig closed from beneath it, an older one there: the quote stays in front.
    rerender(view(1, [row], null));
    expect(screen.getByTestId('detail')).toBeTruthy();
    expect(pageInFrontRef.current).toBe(QUOTE);
  });

  it('New quote opened by hand over that gig stays in front when the older request lands', async () => {
    const { pageInFrontRef, consumed, view } = slow();
    const { rerender } = render(view(1, null));
    rerender(view(2, null));
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'New quote' })[0]);
      await new Promise((r) => setTimeout(r, 0));
    });
    await screen.findByTestId('editor');
    rerender(view(2, [row]));
    await waitFor(() => expect(consumed).toHaveBeenCalled());
    rerender(view(2, [row], null));
    expect(screen.getByTestId('editor')).toBeTruthy();
    expect(pageInFrontRef.current).toBe(true);
  });

  it('a quote read on its own (not in the list) opens beneath a gig tapped during the read', async () => {
    let answer: (v: unknown) => void = () => {};
    mocks.getQuote.mockReturnValue(new Promise((r) => { answer = r; }));
    const { pageInFrontRef, view } = slow();
    const { rerender } = render(view(1, []));
    await waitFor(() => expect(mocks.getQuote).toHaveBeenCalledWith(QUOTE));
    rerender(view(2, [], null));
    await act(async () => answer({ data: row, error: null }));
    expect(screen.queryByTestId('detail')).toBeNull();
    rerender(view(1, [], null));
    await screen.findByTestId('detail');
    expect(pageInFrontRef.current).toBe(QUOTE);
  });

  // The read is on its way; meanwhile the user starts a new quote.
  const readWithNewQuote = async () => {
    let answer: (v: unknown) => void = () => {};
    mocks.getQuote.mockReturnValue(new Promise((r) => { answer = r; }));
    // Its save: closes the editor when it ends.
    let saved: () => void = () => {};
    let shares = false;
    const onCreateNew = vi.fn((q: unknown, _o: unknown, close: () => void, share: (q: unknown, send: boolean) => void) => new Promise<boolean>((r) => {
      saved = () => { close(); if (shares) share(q, false); r(true); };
    }));
    const pageInFrontRef: { current: boolean | string; left?: number } = { current: false };
    const view = (frontKey: number, realQuotes: DbQuote[], focusQuoteId: string | null = QUOTE) => (
      <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={realQuotes} onShowToast={vi.fn()} frontKey={frontKey} pageInFrontRef={pageInFrontRef} focusQuoteId={focusQuoteId} focusAskedAt={1} onFocusConsumed={vi.fn()} onCreateNew={onCreateNew as never} />
    );
    const { rerender } = render(view(1, []));
    await waitFor(() => expect(mocks.getQuote).toHaveBeenCalledWith(QUOTE));
    rerender(view(1, [], null));
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'New quote' })[0]);
      await new Promise((r) => setTimeout(r, 0));
    });
    await screen.findByTestId('editor');
    return {
      rerender, view, pageInFrontRef,
      land: () => act(async () => answer({ data: row, error: null })),
      save: () => fireEvent.click(screen.getByRole('button', { name: 'Save new' })),
      saveEnds: (opts?: { share: boolean }) => act(async () => { shares = !!opts?.share; saved(); }),
    };
  };

  it('a quote read on its own never covers the new quote started during the read: the app asks', async () => {
    const { land } = await readWithNewQuote();
    await land();
    await screen.findByText('Open another quote?');
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.getByTestId('editor')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText('Open another quote?')).toBeNull(), { timeout: 5000 });
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.getByTestId('editor')).toBeTruthy();
  });

  it('discarded there, the new quote gives way to the one asked for', async () => {
    const { land } = await readWithNewQuote();
    await land();
    await screen.findByText('Open another quote?');
    fireEvent.click(screen.getByRole('button', { name: /^Discard/ }));
    await screen.findByTestId('detail');
    await waitFor(() => expect(screen.queryByTestId('editor')).toBeNull(), { timeout: 5000 });
  });

  it('with a gig opened over that new quote, the question waits for Back', async () => {
    const { rerender, view, land } = await readWithNewQuote();
    rerender(view(2, [], null));
    await land();
    expect(screen.queryByText('Open another quote?')).toBeNull();
    expect(screen.queryByTestId('detail')).toBeNull();
    rerender(view(1, [], null));
    await screen.findByText('Open another quote?');
    expect(screen.getByTestId('editor')).toBeTruthy();
  });

  it('saved while the app asks: nothing left to ask, the quote asked for opens', async () => {
    const { land, save, saveEnds } = await readWithNewQuote();
    save();
    await land();
    await screen.findByText('Open another quote?');
    await saveEnds();
    await screen.findByTestId('detail');
    await waitFor(() => expect(screen.queryByText('Open another quote?')).toBeNull(), { timeout: 5000 });
    expect(screen.queryByTestId('editor')).toBeNull();
  });

  it('saved beneath a gig: the quote asked for waits beneath it too, with no question', async () => {
    const { rerender, view, land, save, saveEnds, pageInFrontRef } = await readWithNewQuote();
    save();
    rerender(view(2, [], null));
    await land();
    await saveEnds();
    expect(screen.queryByText('Open another quote?')).toBeNull();
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(pageInFrontRef.current).toBe(false);
    rerender(view(1, [], null));
    await screen.findByTestId('detail');
    expect(screen.queryByText('Open another quote?')).toBeNull();
  });

  it('saved and shared while the app asks: the quote asked for waits for the share sheet to close', async () => {
    const { rerender, view, land, save, saveEnds, pageInFrontRef } = await readWithNewQuote();
    save();
    await land();
    await screen.findByText('Open another quote?');
    await saveEnds({ share: true });
    await screen.findByTestId('share');
    await waitFor(() => expect(screen.queryByText('Open another quote?')).toBeNull(), { timeout: 5000 });
    expect(screen.queryByTestId('detail')).toBeNull();
    // A gig opened meanwhile stays in front of it.
    rerender(view(2, [], null));
    fireEvent.click(screen.getByRole('button', { name: 'Close share' }));
    await waitFor(() => expect(screen.queryByTestId('share')).toBeNull(), { timeout: 5000 });
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(pageInFrontRef.current).toBe(false);
    rerender(view(1, [], null));
    await screen.findByTestId('detail');
  });

  it('a quote read while the share sheet is open waits for it too', async () => {
    const { land, save, saveEnds } = await readWithNewQuote();
    save();
    await saveEnds({ share: true });
    await screen.findByTestId('share');
    await land();
    expect(screen.queryByTestId('detail')).toBeNull();
    expect(screen.queryByText('Open another quote?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close share' }));
    await screen.findByTestId('detail');
  });

  it('something else chosen while it waits: the quote asked for does not come any more', async () => {
    const { rerender, view, land, save, saveEnds } = await readWithNewQuote();
    save();
    await saveEnds({ share: true });
    await screen.findByTestId('share');
    await land();
    // Two panes: the list stays beside the sheet. A new quote started from it is asked nothing.
    fireEvent.click(screen.getAllByRole('button', { name: 'New quote' })[0]);
    await screen.findByTestId('editor');
    expect(screen.queryByText('Open another quote?')).toBeNull();
    save();
    await saveEnds();
    await waitFor(() => expect(screen.queryByTestId('editor')).toBeNull(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: 'Close share' }));
    await waitFor(() => expect(screen.queryByTestId('share')).toBeNull(), { timeout: 5000 });
    rerender(view(1, [], null));
    expect(screen.queryByTestId('detail')).toBeNull();
  });
});
