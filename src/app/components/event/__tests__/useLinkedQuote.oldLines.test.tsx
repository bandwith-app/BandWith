/**
 * Review 12-20 (2) M1: the event page's quote (useLinkedQuote) shows an old line (saved before
 * #123, only its description) under its service's name; the calendar's linked-quote editor reads
 * its quote through the same data-layer naming, so it saves the service's name.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor } from '@testing-library/react';
import AuthenticatedAppSrc from '@/app/AuthenticatedApp.tsx?raw';

const BAND = '11111111-1111-4111-8111-111111111111';
const DESC = 'Entrance, ceremony highlights & exit (30-45 mins)';
const row = {
  id: '22222222-2222-4222-8222-222222222222', band_id: BAND, quote_number: 'Q-1', status: 'sent', client_name: 'Emma',
  custom_items: [{ id: 'srv-ceremony', description: DESC, amount: 900, quantity: 1 }],
};
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [row], error: null }) : () => chain),
  });
  return { supabase: { from: () => chain, rpc: vi.fn() }, getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ custom_services: [{ id: 'srv-ceremony', name: 'Ceremony Live Music', description: DESC }] })),
}));

import { useLinkedQuote } from '../QuoteSections';

const Probe = () => {
  const { quote } = useLinkedQuote('e1', undefined, true);
  return <div data-testid="line">{quote?.customItems?.[0]?.name ?? 'none'}</div>;
};

afterEach(cleanup);

describe('M1: old lines named', () => {
  it('the event page’s quote shows the service’s name', async () => {
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('line').textContent).toBe('Ceremony Live Music'));
  });

  it('the calendar’s linked-quote editor opens the quote with its lines named', () => {
    const at = AuthenticatedAppSrc.indexOf('nameOldCustomLines([rows[0]');
    expect(at).toBeGreaterThan(-1);
    expect(AuthenticatedAppSrc.slice(at, at + 400)).toMatch(/dbQuoteToAppQuote\(named/);
  });
});
