/** Walk L4: a quote opened from a row of Home closed into the Quotes list, not Home. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({ QuoteCreationWizard: () => null }));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: ({ onClose }: { onClose: () => void }) => <button type="button" onClick={onClose}>Close quote</button>,
}));

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';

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
