/**
 * 183 (Dec 20 feedback), review L3: the quote's own path. From an accepted
 * quote, Final balance > "Set up payments" opens Pricing; when Pricing closes
 * the balance sheet opens again. The sheet and the client link section are
 * stand-ins here. Made-up client (New York area).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'The Night Shift' }, bands: [] }),
}));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));
vi.mock('../QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/quotes/DepositReceivedSheet', () => ({ DepositReceivedSheet: () => null }));
vi.mock('../QuoteClientLink', () => ({
  QuoteClientLink: ({ onBalance }: { onBalance?: () => void }) =>
    onBalance ? (
      <button type="button" onClick={onBalance}>
        Final balance
      </button>
    ) : null,
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: ({ open, onOpenPricing }: { open: boolean; onOpenPricing?: () => void }) =>
    open ? (
      <div role="dialog" aria-label="Ask for the balance">
        <button type="button" onClick={onOpenPricing}>
          Set up payments
        </button>
      </div>
    ) : null,
}));

// Rendering the quote is slow on a loaded machine.
vi.setConfig({ testTimeout: 60_000 });

import { QuoteDetailModal } from '../QuoteDetailModal';

const quote = {
  id: '6d1f3c2a-1b7e-4c55-9a40-2f8e1d0c7b31',
  quoteNumber: 'Q-2026-0042',
  status: 'ACCEPTED',
  clientName: 'Emma Parker',
  clientEmail: 'emma@hudsonvalleyweddings.example',
  currency: 'USD',
  total: 3600,
  subtotal: 3600,
  baseFee: 3600,
  depositRequired: false,
  eventDate: '2026-12-26',
  eventName: 'Hudson Valley Wedding',
  eventType: 'wedding',
  musicians: [],
  customItems: [],
  lineItems: [],
} as any;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('QuoteDetailModal: back from "Set up payments" to the balance (183, review L3)', () => {
  it('the balance sheet opens again when Pricing closes', async () => {
    let afterClose: (() => void) | undefined;
    const onOpenBandSettings = vi.fn((after?: () => void) => {
      afterClose = after;
    });
    render(<QuoteDetailModal quote={quote} onClose={vi.fn()} onOpenBandSettings={onOpenBandSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'Final balance' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Set up payments' }));
    expect(onOpenBandSettings).toHaveBeenCalledTimes(1);
    // Pricing is over it: the sheet is closed meanwhile.
    expect(screen.queryByRole('dialog', { name: 'Ask for the balance' })).toBeNull();
    expect(typeof afterClose).toBe('function');
    // Pricing closes (saved or not): the balance sheet is back.
    act(() => afterClose?.());
    expect(await screen.findByRole('dialog', { name: 'Ask for the balance' })).toBeTruthy();
  });
});
