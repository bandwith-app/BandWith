/**
 * Dec 26: a quote whose gig had another date or time was in "Your turn" of Quotes and nowhere on Home, and so
 * were four more. The whole page, from the band's rows: the same quotes, words and buttons as in Quotes.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const server = vi.hoisted(() => ({ signals: {} as Record<string, unknown> | null, asked: 0 }));
vi.mock('@/lib/services/quoteSignals', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteSignals')>()),
  getQuoteSignals: async () => {
    server.asked += 1;
    return server.signals;
  },
}));
vi.mock('@/lib/BandContext', async (orig) => {
  const band = { id: 'b1', name: 'Velvet Static', members: [{ id: 'm1' }, { id: 'm2' }] };
  return { ...(await orig<typeof import('@/lib/BandContext')>()), useBand: () => ({ isAdmin: true, selectedBand: band, bands: [] }), useOptionalBand: () => ({ isAdmin: true, selectedBand: band }) };
});
vi.mock('@/app/hooks/useGigReadiness', () => ({ useGigReadiness: () => null }));
vi.mock('@/app/components/duo', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo')>()), BandDeskMode: () => null }));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));

import { HomeView } from '../HomeView';
import { DATE_HOLDS_CHANGED } from '@/lib/dateHolds';
import { groupQuotes, quoteStateText, quoteStepLabel, type QuoteSignals } from '@/lib/quoteTurn';
import { dbQuoteToAppQuote } from '@/lib/services/quotes';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
afterEach(cleanup);

const t = ((s: string) => s) as Parameters<typeof quoteStateText>[1];
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const s0: QuoteSignals = { question: null, replied: false, viewedAt: null, changed: false, newClient: false, linkOff: false, toldAt: new Date().toISOString(), gig: 'none', gigDate: null, depositReceived: null, balanceAsked: false, paid: false };
const row = (id: string, over: Record<string, unknown> = {}) => ({ id, band_id: 'b1', status: 'sent', client_name: `Client ${id}`, event_name: `Party ${id}`, event_date: day(90), sent_at: day(-10), ...over });
const rows = [
  row('no_gig', { status: 'accepted' }),
  row('gig_waiting', { status: 'accepted' }),
  row('question'),
  row('expired', { valid_until: day(-3) }),
  row('new_client'),
  row('link_off'),
  row('gig_apart'),
  row('changed'),
  row('balance_due', { status: 'accepted', event_date: day(-10) }),
  row('waiting'),
];
const signals: Record<string, QuoteSignals> = {
  no_gig: s0,
  gig_waiting: { ...s0, gig: 'pending' },
  question: { ...s0, question: 'Can you play until midnight?' },
  expired: s0,
  new_client: { ...s0, newClient: true },
  link_off: { ...s0, linkOff: true },
  gig_apart: { ...s0, gigApart: true },
  changed: { ...s0, changed: true },
  balance_due: { ...s0, gig: 'confirmed' },
  waiting: s0,
};
const home = (onOpenQuote = vi.fn()) => (
  <HomeView
    {...({ selectedBand: { id: 'b1', name: 'Velvet Static' }, expandedCard: null, setExpandedCard: () => {}, upcomingRehearsals: [], isHidden: false, currentUserId: 'u1', eventMembersMap: {}, onSelectEvent: () => {}, isAdmin: true, onOpenQuote } as unknown as React.ComponentProps<typeof HomeView>)}
    dashboardData={{ upcomingEvents: [], recentQuotes: rows } as never}
  />
);
const list = () => screen.getByTestId('your-turn');

describe('Home and the Quotes list agree on whose turn it is', () => {
  // First: nothing of this band was read before.
  it('where the quotes stand could not be read: said, and Try again reads it', async () => {
    server.signals = null;
    render(home());
    const again = await screen.findByRole('button', { name: /Try again/ });
    const before = server.asked;
    server.signals = signals;
    fireEvent.click(again);
    await waitFor(() => expect(server.asked).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull());
  });

  it('the same quotes, each with its words and its button, and the count is theirs', async () => {
    server.signals = signals;
    const onOpenQuote = vi.fn();
    render(home(onOpenQuote));
    await waitFor(() => expect(within(list()).getByText(quoteStateText('question', t))).toBeTruthy());
    const more = within(list()).queryByRole('button', { name: /more$/ });
    if (more) fireEvent.click(more);
    const turn = groupQuotes(rows.map((r) => dbQuoteToAppQuote(r as never)), signals).find((g) => g.group === 'turn')!.rows;
    expect(turn).toHaveLength(9);
    for (const { quote, turn: it } of turn) {
      const button = within(list()).getByRole('button', { name: `${quoteStepLabel(it, t)}: Party ${quote.id}, ${quoteStateText(it.state, t)}` });
      fireEvent.click(button);
      expect(onOpenQuote).toHaveBeenLastCalledWith(quote.id);
    }
    expect(list().querySelectorAll('[data-turn="quote"]')).toHaveLength(9);
    expect(screen.getByRole('heading', { name: /Your turn/ }).textContent).toContain('9');
  });

  it('a date confirmed or moved while Home is open: read again', async () => {
    server.signals = signals;
    render(home());
    await waitFor(() => expect(list().querySelector('[data-state="gig_apart"]') ?? within(list()).getByText(/more$/)).toBeTruthy());
    const before = server.asked;
    server.signals = Object.fromEntries(Object.keys(signals).map((id) => [id, { ...s0, gig: 'confirmed' as const, depositReceived: true }]));
    await act(async () => void window.dispatchEvent(new Event(DATE_HOLDS_CHANGED)));
    await waitFor(() => expect(server.asked).toBeGreaterThan(before));
    await waitFor(() => expect(list().querySelectorAll('[data-state="gig_apart"], [data-state="question"], [data-state="no_gig"]')).toHaveLength(0));
  });
});
