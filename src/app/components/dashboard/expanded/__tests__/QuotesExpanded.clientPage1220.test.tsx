/**
 * Feedback 12-20 #143: the admin marks a quote accepted or declined; when the
 * client's page could not be updated (bw_quote_link_set_outcome failed) the
 * admin only read "Quote marked as declined" while the page still offered
 * Accept. Now the service returns it (pageError) and the app says so, with
 * "Try again".
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({ mark: vi.fn(), record: vi.fn() }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  markQuoteOutcome: mocks.mark,
  retryOutcomeOnClientLink: mocks.record,
  syncQuoteHoldEvent: vi.fn().mockResolvedValue({ data: null, error: null }),
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: vi.fn() }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onSetOutcome: (q: any, o: 'ACCEPTED' | 'DECLINED') => void }) => (
    <>
      <button type="button" onClick={() => p.onSetOutcome(p.quote, 'ACCEPTED')}>mark accepted</button>
      <button type="button" onClick={() => p.onSetOutcome(p.quote, 'DECLINED')}>mark declined</button>
    </>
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
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';

const row = {
  id: QUOTE, band_id: BAND, quote_number: 'Q-2027-0031', status: 'sent', client_name: 'Emma Brooks',
  client_email: 'emma@hudsonevents.example', event_name: 'Year-End Gala', event_date: '2027-01-09',
  currency: 'USD', total: 4700, musicians: [],
} as unknown as DbQuote;

let toasts: AppToast[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
beforeEach(() => {
  toasts = [];
  window.addEventListener(APP_TOAST_EVENT, onToast);
});
afterEach(() => {
  window.removeEventListener(APP_TOAST_EVENT, onToast);
  cleanup();
  vi.clearAllMocks();
});

const mark = async (which: 'mark accepted' | 'mark declined') => {
  render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
  await act(async () => {
    fireEvent.click(await screen.findByText(which, undefined, { timeout: 10_000 }));
  });
};

describe('QuotesExpanded: the client page not updated (#143)', () => {
  it('declined, the page still asks: the admin is told, Try again updates it', async () => {
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'declined' }, gig: null, undo: null, pageError: new Error('offline') }, error: null });
    await mark('mark declined');
    await waitFor(() => expect(toasts.some((x) => x.type === 'error')).toBe(true));
    const warn = toasts.find((x) => x.type === 'error')!;
    expect(warn.message).toBe('The client’s page was not updated: it still asks them to answer. Try again.');
    expect(warn.action?.label).toBe('Try again');
    mocks.record.mockResolvedValue(null);
    await act(async () => {
      await warn.action!.onClick();
    });
    expect(mocks.record).toHaveBeenCalledWith(QUOTE, 'declined');
    expect(toasts[toasts.length - 1]).toMatchObject({ message: 'The client’s page now shows the answer.', type: 'success' });
  });

  it('review L14: the answer changed before Try again: nothing written, the admin is told', async () => {
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'declined' }, gig: null, undo: null, pageError: new Error('offline') }, error: null });
    await mark('mark declined');
    await waitFor(() => expect(toasts.some((x) => x.type === 'error')).toBe(true));
    const warn = toasts.find((x) => x.type === 'error')!;
    mocks.record.mockResolvedValue('changed');
    await act(async () => {
      await warn.action!.onClick();
    });
    expect(toasts[toasts.length - 1]).toMatchObject({
      message: 'This quote’s answer changed meanwhile, so the client’s page was left as it is.',
      type: 'info',
    });
    expect(toasts.filter((x) => x.type === 'error')).toHaveLength(1);
  });

  it('accepted, the page still asks: told too', async () => {
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'accepted' }, gig: null, undo: null, pageError: new Error('offline') }, error: null });
    await mark('mark accepted');
    await waitFor(() =>
      expect(toasts.find((x) => x.type === 'error')?.message).toBe('The client’s page was not updated: it still asks them to accept. Try again.'),
    );
  });

  it('the page updated: nothing more', async () => {
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'declined' }, gig: null, undo: null, pageError: null }, error: null });
    await mark('mark declined');
    await waitFor(() => expect(mocks.mark).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    expect(toasts.filter((x) => x.type === 'error')).toEqual([]);
  });
});
