/**
 * 183 (Dec 20 feedback), merge review: "Set up payments" on a quote's balance
 * sheet opens Pricing. A gig from a notification over it takes the Quotes page
 * off screen and Back draws it anew, with no quote open: when Pricing closes,
 * the quote opens again and its balance sheet with it.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent } from '@testing-library/react';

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
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
// The quote page as a stand-in that uses the real way back, like its balance sheet does.
vi.mock('@/app/components/quotes/QuoteDetailModal', async () => {
  const { useState } = await import('react');
  const { useWayBack } = await import('@/app/hooks/useAfterClose');
  return {
    QuoteDetailModal: ({ quote, onOpenBandSettings }: { quote: { id: string }; onOpenBandSettings?: (then?: () => void) => void }) => {
      const [sheet, setSheet] = useState(false);
      const reopen = useWayBack(`balance:quote:${quote.id}`, () => setSheet(true));
      return (
        <div data-testid="quote" data-id={quote.id}>
          <button type="button" onClick={() => onOpenBandSettings?.(reopen)}>Set up payments</button>
          {sheet && <div role="dialog" aria-label="Final balance" />}
        </div>
      );
    },
  };
});

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';

const row = {
  id: QUOTE, band_id: BAND, quote_number: 'Q-2027-0007', status: 'sent', client_name: 'Jordan Lee',
  client_email: 'jordan@brooklynevents.example', event_name: 'Rooftop wedding', event_date: '2027-06-12',
  currency: 'USD', total: 4200, musicians: [],
} as unknown as DbQuote;

afterEach(cleanup);

const open = async (then: { current?: () => void }) => {
  const view = render(
    <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} onOpenBandSettings={(after) => { then.current = after; }} />,
  );
  fireEvent.click(await screen.findByText('Set up payments'));
  return view;
};

describe('QuotesExpanded: back from Pricing (183)', () => {
  it('the page still on screen: the same quote, its balance sheet open', async () => {
    const then: { current?: () => void } = {};
    await open(then);
    act(() => then.current?.());
    expect(screen.getByRole('dialog', { name: 'Final balance' })).toBeInTheDocument();
  });

  it('the page drawn anew: the quote opens again with its balance sheet', async () => {
    const then: { current?: () => void } = {};
    const view = await open(then);
    view.unmount();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} />);
    expect(screen.queryByTestId('quote')).toBeNull();
    act(() => then.current?.());
    expect(screen.getByTestId('quote')).toHaveAttribute('data-id', QUOTE);
    expect(screen.getByRole('dialog', { name: 'Final balance' })).toBeInTheDocument();
  });

  it('another quote opened in the meantime stays', async () => {
    const other = { ...row, id: '33333333-3333-4333-8333-333333333333', quote_number: 'Q-2027-0008' } as unknown as DbQuote;
    const then: { current?: () => void } = {};
    const view = await open(then);
    view.unmount();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row, other]} onShowToast={vi.fn()} focusQuoteId={other.id} onFocusConsumed={vi.fn()} />);
    act(() => then.current?.());
    expect(screen.getByTestId('quote')).toHaveAttribute('data-id', other.id);
    expect(screen.queryByRole('dialog', { name: 'Final balance' })).toBeNull();
  });
});
