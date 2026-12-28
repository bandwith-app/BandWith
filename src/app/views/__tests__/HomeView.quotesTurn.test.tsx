/**
 * Dec 26: a quote whose gig had another date or time was in "Your turn" of Quotes and nowhere on Home, and so
 * were four more. The whole page, from the band's rows: the same quotes, words and buttons as in Quotes.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { OVERVIEW_SPANS } from '@/lib/moneyOverview';

const server = vi.hoisted(() => ({ signals: {} as Record<string, unknown> | null, asked: 0, money: { missing: true } as Record<string, unknown>, moneyAsked: 0, moneyRead: Promise.resolve() }));
vi.mock('@/lib/services/quoteSignals', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteSignals')>()),
  getQuoteSignals: async () => {
    server.asked += 1;
    return server.signals;
  },
}));
vi.mock('@/lib/services/moneyOverview', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/moneyOverview')>()),
  getMoneyOverviewRows: async () => {
    server.moneyAsked += 1;
    await server.moneyRead;
    return server.money;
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
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { QUOTE_CHANGED } from '@/lib/quoteChanged';
import { BACK_MS } from '@/app/hooks/useBackInFront';
import { groupQuotes, quoteStateText, quoteStepLabel, type QuoteSignals } from '@/lib/quoteTurn';
import { parseOverviewRows } from '@/lib/moneyOverview';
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

  it('who owes the band could not be read: said too, never “all caught up”, and Try again reads it', async () => {
    server.signals = {};
    server.money = { data: null, error: new Error('unreadable') };
    render(home());
    const again = await screen.findByRole('button', { name: /Try again/ });
    server.money = { missing: true };
    fireEvent.click(again);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull());
  });

  it('“all caught up” only once the money and the quotes are read', async () => {
    server.signals = Object.fromEntries(rows.map((r) => [r.id, { ...s0, gig: 'confirmed' as const, depositReceived: true, paid: true }]));
    let read = () => {};
    server.moneyRead = new Promise<void>((r) => { read = r; });
    const before = server.asked;
    const quiet = (
      <HomeView
        {...({ selectedBand: { id: 'b1', name: 'Velvet Static' }, expandedCard: null, setExpandedCard: () => {}, upcomingRehearsals: [], isHidden: false, currentUserId: 'u1', eventMembersMap: {}, onSelectEvent: () => {}, isAdmin: true, onOpenQuote: vi.fn() } as unknown as React.ComponentProps<typeof HomeView>)}
        dashboardData={{ upcomingEvents: [{ id: 'r1', title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: day(3), start_time: '20:00:00', band_id: 'b1' }], recentQuotes: rows.filter((r) => r.status === 'accepted') } as never}
      />
    );
    render(quiet);
    await waitFor(() => expect(server.asked).toBeGreaterThan(before));
    await act(async () => void (await new Promise((r) => setTimeout(r, 400))));
    expect(screen.queryByText(/all caught up/)).toBeNull();
    await act(async () => read());
    server.moneyRead = Promise.resolve();
    await waitFor(() => expect(screen.getByText(/all caught up/)).toBeTruthy());
  });

  it('the morning after a gig with no quote: its money once it is over, and never “all caught up” before', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 9) });
    try {
      server.signals = {};
      server.money = { data: parseOverviewRows({ gigs: [{ id: 'e9', title: 'Dune House Party', event_date: '2026-12-25', status: 'confirmed', event_type: 'gig', fee: 600, client_name: 'Marco Bell' }] }), error: null };
      const after = (times: Record<string, string>) => (
        <HomeView
          {...({ selectedBand: { id: 'b1', name: 'Velvet Static' }, expandedCard: null, setExpandedCard: () => {}, upcomingRehearsals: [], isHidden: false, currentUserId: 'u1', eventMembersMap: {}, onSelectEvent: () => {}, isAdmin: true } as unknown as React.ComponentProps<typeof HomeView>)}
          dashboardData={{
            upcomingEvents: [{ id: 'r1', title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: '2026-12-29', start_time: '20:00:00', band_id: 'b1' }],
            lastNight: [{ id: 'e9', title: 'Dune House Party', event_type: 'gig', status: 'confirmed', event_date: '2026-12-25', band_id: 'b1', ...times }],
            recentQuotes: [],
          } as never}
        />
      );
      const { rerender } = render(after({}));
      await act(async () => void (await new Promise((r) => setTimeout(r, 400))));
      expect(screen.queryByText(/all caught up/)).toBeNull();
      rerender(after({ start_time: '20:00:00', end_time: '23:00:00' }));
      await waitFor(() => expect(list().querySelector('[data-turn="owing"]')?.textContent).toContain('Marco Bell'));
    } finally {
      vi.useRealTimers();
      server.money = { missing: true };
    }
  });

  describe('left open the morning after a gig nobody wrote the hours of', () => {
    const morning = async (at: Date) => {
      vi.useFakeTimers({ toFake: ['Date'], now: at });
      server.signals = {};
      server.money = { data: parseOverviewRows({ gigs: [{ id: 'e9', title: 'Dune House Party', event_date: '2026-12-25', status: 'confirmed', event_type: 'gig', fee: 600, client_name: 'Marco Bell' }] }), error: null };
      const page = () => (
        <HomeView
          {...({ selectedBand: { id: 'b1', name: 'Velvet Static' }, expandedCard: null, setExpandedCard: () => {}, upcomingRehearsals: [], isHidden: false, currentUserId: 'u1', eventMembersMap: {}, onSelectEvent: () => {}, isAdmin: true } as unknown as React.ComponentProps<typeof HomeView>)}
          dashboardData={data as never}
        />
      );
      const data = {
        upcomingEvents: [{ id: 'r1', title: 'Rehearsal', event_type: 'rehearsal', status: 'confirmed', event_date: '2026-12-29', start_time: '20:00:00', band_id: 'b1' }],
        lastNight: [{ id: 'e9', title: 'Dune House Party', event_type: 'gig', status: 'confirmed', event_date: '2026-12-25', band_id: 'b1' }],
        recentQuotes: [],
      };
      const { rerender } = render(page());
      await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
      expect(document.querySelector('[data-turn="owing"]')).toBeNull();
      expect(screen.queryByText(/all caught up/)).toBeNull();
      return () => rerender(page());
    };
    const owed = () => list().querySelector('[data-turn="owing"]')?.textContent;
    afterEach(() => {
      vi.useRealTimers();
      server.money = { missing: true };
    });

    it('at noon its money is there by itself, with nothing else changing', async () => {
      await morning(new Date(2026, 11, 26, 11, 59, 59, 200));
      await waitFor(() => expect(owed()).toContain('Marco Bell'), { timeout: 3000 });
    });

    it('drawn again after noon: the list and “all caught up” go by one clock', async () => {
      const again = await morning(new Date(2026, 11, 26, 9));
      vi.setSystemTime(new Date(2026, 11, 26, 12, 30));
      again();
      expect(screen.queryByText(/all caught up/)).toBeNull();
      // The phone's timer slept: the app comes back in front.
      await act(async () => void window.dispatchEvent(new Event('focus')));
      expect(owed()).toContain('Marco Bell');
      expect(screen.queryByText(/all caught up/)).toBeNull();
    });
  });

  it('left open past midnight, what is owed is read again: tonight’s gig is to collect from tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 26, 23, 59, 59, 200) });
    try {
      server.signals = {};
      server.money = { missing: true };
      render(home());
      await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
      const before = server.moneyAsked;
      await waitFor(() => expect(server.moneyAsked).toBeGreaterThan(before), { timeout: 3000 });
    } finally {
      vi.useRealTimers();
    }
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
      // With the step the button names: Quotes does it as from its own row.
      expect(onOpenQuote).toHaveBeenLastCalledWith(quote.id, it);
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

  // Dec 26: asked or paid from here, the row stayed with the same button: a client would have been asked twice.
  const balanceRow = () => list().querySelector('[data-state="balance_due"]') ?? within(list()).queryByText(quoteStateText('balance_due', t));
  const only = (over: Partial<QuoteSignals>) => ({ ...Object.fromEntries(Object.keys(signals).map((id) => [id, { ...s0, gig: 'confirmed' as const, depositReceived: true }])), balance_due: { ...s0, gig: 'confirmed' as const, ...over } });
  const shown = async () => {
    server.signals = only({});
    render(home());
    await waitFor(() => expect(balanceRow()).toBeTruthy());
  };
  it.each([
    ['asked for', PAYOUTS_CHANGED, { balanceAsked: true }],
    ['marked paid', PAYOUTS_CHANGED, { paid: true }],
    ['asked for on the quote’s own page', QUOTE_CHANGED, { balanceAsked: true }],
  ])('the balance %s: its row goes at once, with one read', async (_what, said, over) => {
    await shown();
    const before = server.asked;
    server.signals = only(over);
    await act(async () => {
      window.dispatchEvent(new Event(said));
      window.dispatchEvent(new Event(QUOTE_CHANGED));
    });
    await waitFor(() => expect(balanceRow()).toBeNull());
    expect(server.asked).toBe(before + 1);
  });

  it('sent through another app: read on the way back, and another admin’s change too, not at each look away', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get');
    const state = vi.spyOn(document, 'visibilityState', 'get');
    const go = (away: boolean) => {
      hidden.mockReturnValue(away);
      state.mockReturnValue(away ? 'hidden' : 'visible');
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 400))));
    const clock = vi.spyOn(Date, 'now');
    let now = 1_900_000_000_000;
    clock.mockImplementation(() => now);
    try {
      await shown();
      const before = server.asked;
      // WhatsApp is in front when the send is recorded.
      go(true);
      server.signals = only({ balanceAsked: true });
      window.dispatchEvent(new Event(PAYOUTS_CHANGED));
      await settled();
      expect(server.asked).toBe(before);
      now += 3_000;
      go(false);
      await waitFor(() => expect(balanceRow()).toBeNull());
      expect(server.asked).toBe(before + 1);
      // A look at a message and back: nothing is read again.
      now += 2_000;
      go(true);
      go(false);
      await settled();
      expect(server.asked).toBe(before + 1);
      // Later, the other admin put it back meanwhile.
      now += BACK_MS;
      const moneyBefore = server.moneyAsked;
      server.signals = only({});
      go(true);
      go(false);
      await waitFor(() => expect(balanceRow()).toBeTruthy());
      // Its money with it: a row of the client's, from an older read, would ask again.
      // One load: the year, and the spans before and after it.
      expect(server.moneyAsked).toBe(moneyBefore + 1 + OVERVIEW_SPANS(new Date().getFullYear()).others.length);
    } finally {
      clock.mockRestore();
      hidden.mockRestore();
      state.mockRestore();
    }
  });
});
