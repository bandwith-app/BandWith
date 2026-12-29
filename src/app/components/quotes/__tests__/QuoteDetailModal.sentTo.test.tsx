/**
 * Tenth walk I2: a client changed and saved but not sent is never "Sent to {new email}"; and where the old
 * link now shows another person's quote, the page says so and offers a new link.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const mocks = vi.hoisted(() => ({ state: vi.fn(), rotate: vi.fn() }));
// Tables as the publish reads them (republishClientQuote calls its own module's read, not the mock below).
const tables = vi.hoisted(() => ({ rows: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase', () => {
  const chain = (data: unknown): any => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data, error: null }) : b),
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: (_t, prop) => (name: string) => chain(prop === 'from' ? tables.rows[name] ?? null : null) }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  rotateQuoteLink: mocks.rotate,
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('../QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/quotes/OnlineDeposit', () => ({ OnlineDepositLinks: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';
import type { Quote } from '@/app/data/quotes';
import { republishClientQuote } from '@/lib/services/quoteLinks';

const id = '00000000-0000-4000-8000-000000000042';
const quote = {
  id, bandId: 'b1', quoteNumber: 'Q-2026-0042', status: 'SENT', clientName: 'Maria Lopez', clientEmail: 'maria.lopez@example.com',
  sentAt: '2026-12-28T15:00:00Z', eventTitle: 'Anniversary', eventType: 'private', eventDate: '2027-05-01', currency: 'USD', total: 900, musicians: [],
} as unknown as Quote;
const link = { id: 'l1', quote_id: id, token: 'a'.repeat(64), lang: 'en', status: 'sent', version: 2, version_at: null, sent_at: '2026-12-28T15:00:00Z', revoked_at: null };
const row = (kind: string, min: number) => ({ id: `${kind}${min}`, kind, body: null, channel: null, version: 1, created_at: `2026-12-28T15:${min}:00Z`, link_id: 'l1' });
const state = (...activity: unknown[]) => mocks.state.mockResolvedValue({ data: { link, activity }, error: null });

afterEach(() => {
  cleanup();
  localStorage.clear();
  mocks.state.mockReset();
  mocks.rotate.mockReset();
});

describe('I2: a client changed and not told yet', () => {
  it('told: the line says who it went to', async () => {
    state(row('sent', 10));
    render(<QuoteDetailModal quote={quote} onClose={vi.fn()} />);
    await screen.findByTestId('quote-state');
    expect(document.body.textContent).toContain('Sent to maria.lopez@example.com on Dec 28');
  });

  it('not told: only when it was sent, never the new email', async () => {
    state(row('sent', 10), row('updated', 20));
    render(<QuoteDetailModal quote={quote} onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('quote-state').textContent).toContain('Changed, client not told'));
    await waitFor(() => expect(document.body.textContent).toContain('Sent on Dec 28'));
    expect(document.body.textContent).not.toContain('Sent to maria.lopez');
  });

  // No email or phone on file: the server keeps the link (183), so whoever had it reads the new client's quote.
  it('another person on the same link: said, with a new link; a name fixed is not another person', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity: [row('sent', 10)] }, error: null });
    mocks.rotate.mockResolvedValue({ error: null });
    tables.rows = { quote_links: link, quote_activity: [] };
    // An option with no price stops the publish after the link was read: nothing else of it matters here.
    const unpriced = { ...quote, quoteType: 'proposal', options: [{ id: 'o1', name: 'A', total: 0 }] } as unknown as Quote;
    await republishClientQuote({ ...unpriced, clientName: 'Emma Carter' } as Quote, 'b1', 'The Night Shift', 'Emma Cartr');
    const view = render(<QuoteDetailModal quote={{ ...quote, clientName: 'Emma Carter' } as Quote} onClose={vi.fn()} />);
    await screen.findByTestId('quote-state');
    expect(screen.queryByText(/still has this link/)).toBeNull();
    view.unmount();

    await republishClientQuote(unpriced, 'b1', 'The Night Shift', 'Anna Cole');
    render(<QuoteDetailModal quote={quote} onClose={vi.fn()} />);
    expect(await screen.findByText('Anna Cole still has this link, and it now shows this quote.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Sent to maria.lopez');
    // Review of join-2-1, 6: asked from the fold below, the question opened in the card high above it.
    const fold = screen.getByTestId('quote-link-tools');
    fireEvent.click(within(fold).getByRole('button', { name: /The client’s link/ }));
    fireEvent.click(within(fold).getByRole('button', { name: 'New link' }));
    expect(fold.contains(await screen.findByRole('alertdialog'))).toBe(true);
    fireEvent.click(within(fold).getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByTestId('quote-earlier-new-link'));
    expect(fold.contains(await screen.findByRole('alertdialog'))).toBe(false);
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'New link' }));
    await waitFor(() => expect(mocks.rotate).toHaveBeenCalledWith(id));
  });
});
