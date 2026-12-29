/** Walk L4: a quote opened from a row of Home closed into the Quotes list, not Home. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';

vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
const gig = vi.fn();
vi.mock('@/lib/services/quotes', async (real) => ({
  ...(await real<typeof import('@/lib/services/quotes')>()),
  gigFromAcceptedQuote: (id: string) => gig(id),
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: ({ onClose }: { onClose: () => void }) => <button type="button" onClick={onClose}>Close quote</button>,
}));

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';
import type { QuoteTurn } from '@/lib/quoteTurn';

const row = {
  id: QUOTE, band_id: BAND, quote_number: 'Q-2027-0007', status: 'sent', client_name: 'Jordan Lee',
  client_email: 'jordan@brooklynevents.example', event_name: 'Rooftop wedding', event_date: '2027-06-12',
  currency: 'USD', total: 4200, musicians: [],
} as unknown as DbQuote;

afterEach(cleanup);

const closeQuote = async (focusFromHome: boolean) => {
  const onClose = vi.fn();
  render(<QuotesExpanded bandId={BAND} onClose={onClose} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={QUOTE} focusFromHome={focusFromHome} onFocusConsumed={vi.fn()} />);
  fireEvent.click(await screen.findByText('Close quote'));
  return onClose;
};

describe('a quote opened from Home', () => {
  it('closed, goes back to Home', async () => {
    expect(await closeQuote(true)).toHaveBeenCalled();
  });
  it('one opened from a notification stays on the list', async () => {
    expect(await closeQuote(false)).not.toHaveBeenCalled();
  });
});

/** "Create gig" on Home's "quote accepted" row used to run over the Quotes list, and the gig closed into it. */
describe('the gig step of a quote accepted, taken from Home', () => {
  const accepted = { ...row, status: 'accepted' } as DbQuote;
  const take = () => {
    const calls: string[] = [];
    // As the app does: the ask is cleared once taken.
    const Host = () => {
      const [ask, setAsk] = useState<{ id: string; turn: QuoteTurn } | null>({ id: QUOTE, turn: { group: 'turn', state: 'no_gig', step: 'gig' } });
      return (
        <QuotesExpanded bandId={BAND} realQuotes={rows} onShowToast={toast} focusQuoteId={ask?.id ?? null} focusFromHome={!!ask}
          focusTurn={ask?.turn} onFocusConsumed={() => setAsk(null)}
          onClose={() => calls.push('close')} onOpenEvent={(id) => calls.push(`gig ${id}`)} />
      );
    };
    render(<Host />);
    return calls;
  };
  const rows = [accepted];
  const toast = vi.fn();
  it('the gig opens over Home, not over the list', async () => {
    gig.mockResolvedValue({ data: { eventId: 'e1', confirmed: true, created: true }, error: null });
    const calls = take();
    await waitFor(() => expect(calls).toEqual(['close', 'gig e1']));
  });
  it('one that could not be made leaves that quote open, and closing it goes back Home', async () => {
    gig.mockResolvedValue({ data: null, error: new Error('no') });
    const calls = take();
    fireEvent.click(await screen.findByText('Close quote'));
    expect(calls).toEqual(['close']);
  });
});
