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
vi.mock('@/lib/appToast', () => ({ dismissAppToast: () => {}, showAppToast: mocks.toast, APP_TOAST_EVENT: 'bw:toast' }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onSend: (q: any) => void; onCreateGig?: (q: any) => void }) => (
    <div data-testid="detail" data-status={p.quote.status}>
      <button type="button" onClick={() => p.onSend(p.quote)}>
        Mark as sent
      </button>
      <button type="button" onClick={() => p.onCreateGig?.(p.quote)}>
        Confirm gig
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

describe('158 · "Mark as sent" says so, with Undo', () => {
  it('stays open as Sent, "Marked as sent · Undo", and Undo puts it back to Draft', async () => {
    mocks.sendQuote.mockResolvedValue({ data: { ...row, status: 'sent', sent_at: '2026-12-21T17:00:00Z' }, error: null });
    mocks.undo.mockResolvedValue({ data: { ...row, status: 'draft', sent_at: null }, changed: false, error: null });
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
    expect(mocks.undo).toHaveBeenCalledWith(QUOTE, '2026-12-21T17:00:00Z');
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('DRAFT'));
  });
});

it('"Mark as sent" on a copy that is behind: the client’s yes stays, said, with no "Marked as sent" and no Undo', async () => {
  mocks.sendQuote.mockResolvedValue({ data: { ...row, status: 'accepted', sent_at: '2026-12-20T17:00:00Z' }, error: null, sent: false });
  const told = vi.fn();
  render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={told} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
  });
  await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('ACCEPTED'));
  expect(JSON.stringify(told.mock.calls)).toContain('Emma Parker accepted the quote');
  expect(mocks.toast).not.toHaveBeenCalled();
});

// Dec 26: the phone's time was written on the open quote; a clock ahead then kept it from following the server.
it('not marked as sent: the open quote still follows what the server says next', async () => {
  const at = (iso: string, over = {}) => ({ ...row, updated_at: iso, ...over }) as unknown as DbQuote;
  mocks.sendQuote.mockResolvedValue({ data: null, error: new Error('offline') });
  const page = (r: DbQuote, focus?: string) => <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[r]} onShowToast={vi.fn()} focusQuoteId={focus} onFocusConsumed={vi.fn()} />;
  const view = render(page(at(new Date(Date.now() - 60 * 60_000).toISOString()), QUOTE));
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
  });
  expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('DRAFT');
  // Another admin sends it: the server's time, behind this phone's.
  await act(async () => view.rerender(page(at(new Date(Date.now() - 30 * 60_000).toISOString(), { status: 'sent' }))));
  expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('SENT');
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

describe('Review M3 · Undo only while the quote is still sent', () => {
  it('changed since (viewed, answered): "Couldn’t undo: the quote changed since.", and it stays Sent', async () => {
    mocks.sendQuote.mockResolvedValue({ data: { ...row, status: 'sent', sent_at: '2026-12-21T17:00:00Z' }, error: null });
    mocks.undo.mockResolvedValue({ data: null, changed: true, error: null });
    mocks.getQuote.mockResolvedValue({ data: { ...row, status: 'sent', sent_at: '2026-12-21T17:00:00Z' }, error: null });
    const onShowToast = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={onShowToast} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    const undo = mocks.toast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await undo.onClick();
    });
    expect(mocks.undo).toHaveBeenCalledWith(QUOTE, '2026-12-21T17:00:00Z');
    expect(mocks.updateQuote).not.toHaveBeenCalled();
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith('Couldn’t undo: the quote changed since.', 'error'));
    expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('SENT');
  });
});

describe('Review L2 · a second tap on the same notification still says so', () => {
  it('dismissed, then the same quote again: "This quote was deleted." again', async () => {
    mocks.getQuote.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
    const props = { bandId: BAND, onClose: vi.fn(), realQuotes: [row], onShowToast: vi.fn(), onFocusConsumed: vi.fn() };
    const view = render(<QuotesExpanded {...props} focusQuoteId={GONE} />);
    expect(await screen.findByText('This quote was deleted.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See all quotes' }));
    // The list read again before the notification is let go: what was dismissed stays dismissed.
    await act(async () => view.rerender(<QuotesExpanded {...props} realQuotes={[{ ...row }]} focusQuoteId={GONE} />));
    expect(screen.queryByText('This quote was deleted.')).toBeNull();
    view.rerender(<QuotesExpanded {...props} focusQuoteId={null} />);
    view.rerender(<QuotesExpanded {...props} focusQuoteId={GONE} />);
    expect(await screen.findByText('This quote was deleted.')).toBeTruthy();
    expect(mocks.getQuote.mock.calls.filter(([id]) => id === GONE)).toHaveLength(2);
  });
});

describe('Review H1 · a confirm that failed is remembered for the quote', () => {
  it('Confirm & open gig fails: the quote is marked; it works later: cleared', async () => {
    const accepted = { ...row, status: 'accepted' } as unknown as DbQuote;
    mocks.gigFromQuote.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[accepted]} onShowToast={vi.fn()} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm gig' }));
    });
    await waitFor(() => expect(isQuoteConfirmFailed(QUOTE)).toBe(true));
    mocks.gigFromQuote.mockResolvedValueOnce({ data: { eventId: 'evt-1', created: false, confirmed: true }, error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm gig' }));
    });
    await waitFor(() => expect(isQuoteConfirmFailed(QUOTE)).toBe(false));
  });
});

describe('Round 2 · L-4 Undo that fails shows the quote as it is now', () => {
  const sendThenUndo = async (onQuotesChanged: () => void, onShowToast = vi.fn()) => {
    mocks.sendQuote.mockResolvedValue({ data: { ...row, status: 'sent', sent_at: '2026-12-21T17:00:00Z' }, error: null });
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={onShowToast} onQuotesChanged={onQuotesChanged} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Mark as sent' }));
    });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalled());
    const undo = mocks.toast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await undo.onClick();
    });
    return onShowToast;
  };

  it('changed: the quote is read again (it is Accepted now), the list is told', async () => {
    mocks.undo.mockResolvedValue({ data: null, changed: true, error: null });
    mocks.getQuote.mockResolvedValue({ data: { ...row, status: 'accepted' }, error: null });
    const onQuotesChanged = vi.fn();
    const onShowToast = await sendThenUndo(onQuotesChanged);
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('ACCEPTED'));
    expect(onQuotesChanged).toHaveBeenCalledTimes(2); // after the send, and after the failed undo
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith('Couldn’t undo: the quote changed since.', 'error'));
  });

  it('gone or refused: not "changed since"', async () => {
    mocks.undo.mockResolvedValue({ data: null, changed: false, gone: true, error: new Error('gone') });
    mocks.getQuote.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
    const onQuotesChanged = vi.fn();
    const onShowToast = await sendThenUndo(onQuotesChanged);
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith('Couldn’t undo: the quote was deleted or you can’t change it.', 'error'));
    expect(onQuotesChanged).toHaveBeenCalledTimes(2);
  });
});

describe('Round 2 · H-1 / L-6 the confirm step', () => {
  const accepted = { ...row, status: 'accepted' } as unknown as DbQuote;
  it('the server says confirmed:false: never "Gig confirmed", marked, and the message is about confirming', async () => {
    mocks.gigFromQuote.mockResolvedValueOnce({ data: { eventId: 'evt-1', created: false, confirmed: false }, error: null });
    const onShowToast = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[accepted]} onShowToast={onShowToast} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm gig' }));
    });
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith('The gig was not confirmed. Open it to see why.', 'error'));
    expect(onShowToast).not.toHaveBeenCalledWith('Gig confirmed', 'success');
    expect(isQuoteConfirmFailed(QUOTE)).toBe(true);
  });

  it('a failed confirm says "Could not confirm the gig", not "create"', async () => {
    mocks.gigFromQuote.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    const onShowToast = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[accepted]} onShowToast={onShowToast} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm gig' }));
    });
    await waitFor(() => expect(onShowToast).toHaveBeenCalledWith(expect.stringMatching(/Could not confirm the gig|Failed to fetch/), 'error'));
    expect(onShowToast).not.toHaveBeenCalledWith('Could not create the gig', 'error');
  });
});
