/**
 * The quote's page in the app says the band size its client reads (Dec 22):
 * a quote with no count and nobody named said "1" here, the band's usual size
 * in the PDF.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, getBandPricing: vi.fn(async () => ({ ...(real.DEFAULT_BAND_PRICING as object), core_members_count: 5 })) };
});
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/quotes/QuoteClientLink', () => ({ QuoteClientLink: ({ children }: { children?: React.ReactNode }) => <>{children}</> }));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));
vi.setConfig({ testTimeout: 60_000 });

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';

const quote = {
  id: '00000000-0000-4000-8000-000000000157', bandId: 'b1', quoteNumber: 'Q-2026-0010', status: 'SENT',
  eventTitle: 'Birthday party', eventDate: '2027-01-09', currency: 'USD', total: 1800, subtotal: 1800, baseFee: 1800,
  clientName: 'Olivia Reed', validUntil: '2027-01-01', musicians: [], productionTier: 'none',
} as any;
/** Prices, client and event are folded (2.0). */
const unfold = () => { for (const n of [/^Prices/, /^Client and event/]) fireEvent.click(screen.getByRole('button', { name: n })); };
const musicians = () => screen.getByText('Musicians').parentElement?.textContent;

afterEach(cleanup);

describe('QuoteDetailModal: the band size the client reads', () => {
  it('nothing saved: the band’s usual size, on the row and on the band’s line', async () => {
    render(<QuoteDetailModal quote={quote} onClose={() => {}} />);
    unfold();
    expect(await screen.findByText('5-piece band')).toBeTruthy();
    expect(musicians()).toBe('Musicians5');
  });
  it('a count saved with nobody named', async () => {
    render(<QuoteDetailModal quote={{ ...quote, musicianCount: 6 }} onClose={() => {}} />);
    unfold();
    expect(await screen.findByText('6-piece band')).toBeTruthy();
    expect(musicians()).toBe('Musicians6');
  });
  it('a package for five with one person named', async () => {
    render(<QuoteDetailModal quote={{ ...quote, musicianCount: 5, musicians: [{ id: 'm1', name: 'Ava Chen', instrument: 'Vocals', fee: 0 }] }} onClose={() => {}} />);
    unfold();
    expect(await screen.findByText('5-piece band')).toBeTruthy();
    expect(musicians()).toBe('Musicians5');
  });
});
