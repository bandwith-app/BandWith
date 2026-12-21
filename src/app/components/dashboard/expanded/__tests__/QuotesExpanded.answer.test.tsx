/**
 * 12-20 #142 #144 #145 #308: the band records the client's answer from the
 * quote. Two steps with their results (the quote, then its gig): "The gig is
 * confirmed" only when it is, with Try again when it is not; an Undo for a
 * mistaken tap; the client's choice made on their page while the quote is
 * open updates its total; a confirmed gig refreshes the calendar at once.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';
const GIG = '33333333-3333-4333-8333-333333333333';

const mocks = vi.hoisted(() => ({
  mark: vi.fn(),
  undo: vi.fn(),
  getQuote: vi.fn(),
  gigFrom: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: { message: 'no' } }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  markQuoteOutcome: mocks.mark,
  undoQuoteOutcome: mocks.undo,
  getQuote: mocks.getQuote,
  gigFromAcceptedQuote: mocks.gigFrom,
}));
vi.mock('@/lib/appToast', async (orig) => ({
  ...(await orig<typeof import('@/lib/appToast')>()),
  showAppToast: mocks.toast,
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: any) => (
    <div data-testid="detail" data-status={p.quote.status} data-total={String(p.quote.total)} data-gig={p.gigStep ? String(p.gigStep.confirmed) : 'none'}>
      <button type="button" onClick={() => p.onSetOutcome(p.quote, 'ACCEPTED')}>tap accepted</button>
      <button type="button" onClick={() => p.onSetOutcome(p.quote, 'DECLINED')}>tap declined</button>
      <button type="button" onClick={() => p.onClientStatus?.(p.quote, 'accepted')}>client answers</button>
      {p.onRetryGig && <button type="button" onClick={() => p.onRetryGig(p.quote)}>try again</button>}
      {p.onUndoOutcome && <button type="button" onClick={p.onUndoOutcome}>undo here</button>}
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
  id: QUOTE, band_id: BAND, quote_number: 'Q-2026-0004', status: 'sent', client_name: 'Emma Ross',
  client_email: 'emma@hudsonevents.example', event_name: 'Year-End Gala', event_date: '2027-12-18',
  currency: 'USD', total: 4700, converted_to_event_id: GIG, musicians: [],
} as unknown as DbQuote;
const UNDO = { outcome: 'accepted', at: '2026-12-20T15:00:00Z', quote: { status: 'sent' } };

const open = async (props: Record<string, unknown> = {}) => {
  const onShowToast = vi.fn();
  const onGigChanged = vi.fn();
  render(
    <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={onShowToast}
      focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} {...({ onGigChanged } as object)} {...props} />,
  );
  await screen.findByTestId('detail', undefined, { timeout: 10_000 });
  return { onShowToast, onGigChanged };
};
const tap = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByText(name));
    await new Promise((r) => setTimeout(r, 20));
  });
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('QuotesExpanded: the band records the client answer (12-20 #142 #144 #145 #308)', () => {
  it('#142: Accepted, but the gig stays on hold: never "The gig is confirmed"; the quote stays open with Try again', async () => {
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'accepted' }, gig: { eventId: GIG, confirmed: false }, undo: UNDO }, error: null });
    const { onShowToast, onGigChanged } = await open();
    await tap('tap accepted');
    const said = [...mocks.toast.mock.calls.map((c) => c[0]), ...onShowToast.mock.calls.map((c) => c[0])];
    expect(said).not.toContain('Quote accepted. The gig is confirmed.');
    expect(said).toContain('Quote accepted, but the gig is not confirmed yet.');
    expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('ACCEPTED');
    expect(screen.getByTestId('detail').getAttribute('data-gig')).toBe('false');
    expect(onGigChanged).not.toHaveBeenCalled();

    mocks.gigFrom.mockResolvedValue({ data: { eventId: GIG, created: false }, error: null });
    await tap('try again');
    expect(mocks.gigFrom).toHaveBeenCalledWith(QUOTE);
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-gig')).toBe('true'));
    expect(onGigChanged).toHaveBeenCalledWith(GIG);
  });

  it('#142 #308: Accepted with the gig confirmed: said so, and the calendar follows at once', async () => {
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'accepted' }, gig: { eventId: GIG, confirmed: true }, undo: UNDO }, error: null });
    const { onGigChanged } = await open();
    await tap('tap accepted');
    expect(mocks.toast).toHaveBeenCalledWith('Quote accepted. The gig is confirmed.', 'success', expect.objectContaining({ label: 'Undo' }));
    expect(onGigChanged).toHaveBeenCalledWith(GIG);
  });

  it('#144: Declined by mistake: the toast has Undo, which brings the quote back', async () => {
    const undoDeclined = { ...UNDO, outcome: 'declined' };
    mocks.mark.mockResolvedValue({ data: { quote: { ...row, status: 'declined' }, gig: null, undo: undoDeclined }, error: null });
    mocks.undo.mockResolvedValue({ data: { undone: true, quote: { ...row } }, error: null });
    await open();
    await tap('tap declined');
    expect(mocks.mark).toHaveBeenCalledWith(QUOTE, 'declined');
    const call = mocks.toast.mock.calls.find((c) => c[0] === 'Marked as declined');
    expect(call?.[2]?.label).toBe('Undo');
    expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('DECLINED');
    // Undo is on the quote too, while it is the answer just recorded.
    expect(screen.getByText('undo here')).toBeTruthy();
    await act(async () => {
      await call?.[2]?.onClick();
    });
    expect(mocks.undo).toHaveBeenCalledWith(QUOTE, undoDeclined);
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('SENT'));
  });

  it('#144: the client answered first (BWQ21): their answer is shown, nothing overwritten', async () => {
    mocks.mark.mockResolvedValue({ data: null, error: Object.assign(new Error('This quote was answered meanwhile'), { code: 'BWQ21' }) });
    mocks.getQuote.mockResolvedValue({ data: { ...row, status: 'declined' }, error: null });
    const { onShowToast } = await open();
    await tap('tap accepted');
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('DECLINED'));
    expect(onShowToast).toHaveBeenCalledWith('The client answered meanwhile: the quote now shows their answer.', 'error');
  });

  it('#145: the client picks Premium on their page while the quote is open: total and status follow, and it is said', async () => {
    const options = [{ id: 'std', name: 'Standard', label: 'Standard', grossFee: 4700 }, { id: 'prem', name: 'Premium', label: 'Premium', grossFee: 5400 }];
    mocks.getQuote.mockResolvedValue({
      data: { ...row, status: 'accepted', total: 5400, deposit_amount: 1620, options, presentation: { acceptedOptionId: 'prem' } },
      error: null,
    });
    const { onShowToast } = await open();
    await tap('client answers');
    await waitFor(() => expect(screen.getByTestId('detail').getAttribute('data-total')).toBe('5400'));
    expect(screen.getByTestId('detail').getAttribute('data-status')).toBe('ACCEPTED');
    expect(onShowToast).toHaveBeenCalledWith(expect.stringContaining('Emma Ross chose Premium'), 'success');
  });
});
