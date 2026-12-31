/**
 * Plan F6: "Money overview" replaces "Total revenue" in Analytics for
 * admins. Every number shown is the one src/lib/moneyOverview.ts works out
 * (two decimals); a member never sees any of it and nothing is asked of the
 * server for them; a reminder is only ever sent by hand from the existing
 * final balance sheet.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  rows: vi.fn(),
  rpc: vi.fn(),
  sheet: vi.fn(),
  markSent: vi.fn(),
  email: vi.fn(),
  plan: { now: null as unknown },
  shell: { now: null as null | 'rail' },
}));

vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, gte: () => chain, lte: () => chain, in: () => chain, or: () => chain, order: () => chain, limit: () => chain, then: (f: any) => Promise.resolve({ data: [], error: null }).then(f) };
  return { supabase: { from: () => chain, rpc: mocks.rpc, functions: { invoke: vi.fn() } } };
});
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => mocks.shell.now }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'leo', instrument: 'Guitar', profile: { full_name: 'Leo M.' } }] } }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'leo' } }) }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => mocks.plan.now }));
vi.mock('@/app/hooks/useData', () => ({ useDashboardData: () => ({ data: null, loading: false }) }));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));
vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/services/bands', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bands')>()), getBandMembers: async () => ({ data: [], error: null }) }));
vi.mock('@/app/components/dashboard/MemberStatsCard', async (orig) => {
  const Real = (await orig<typeof import('@/app/components/dashboard/MemberStatsCard')>()).MemberStatsCard;
  return { MemberStatsCard: (p: React.ComponentProps<typeof Real>) => <div data-testid="member-stats"><Real {...p} /></div> };
});
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => false }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ getEventMemberMoney: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: mocks.rows }));
vi.mock('@/app/components/event/QuoteSections', () => ({
  useLinkedQuote: () => ({ quote: { id: 'q-wedding', status: 'ACCEPTED' }, loading: false, error: null }),
  fetchLinkedQuote: async () => ({ id: 'q-wedding', status: 'ACCEPTED' }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: (props: any) => {
    mocks.sheet(props);
    return <div data-testid="balance-sheet">{props.quote.id}</div>;
  },
}));
vi.mock('@/app/components/money/YearEndSheet', () => ({
  YearEndSheet: (props: any) => (props.open ? <div data-testid="year-end-sheet">{props.bandId}·{props.bandName}</div> : null),
}));
vi.mock('@/lib/services/quoteLinks', () => ({ markQuoteBalanceSent: mocks.markSent, sendQuoteBalanceEmail: mocks.email }));

vi.setConfig({ testTimeout: 30_000 });

import { AnalyticsView } from '../AnalyticsView';
import { moneyOverview, parseOverviewRows } from '@/lib/moneyOverview';
import { moneyFlow } from '@/lib/moneyFlow';
import { gigBandFund, moneyWithCents } from '@/lib/gigExpenses';
import { setActiveCurrency } from '@/lib/currency';

const NOW = new Date(2026, 11, 1, 12, 0);
const rows = parseOverviewRows({
  gigs: [
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-11-25', status: 'completed', event_type: 'festival', fee: 1500, deposit_paid: true, deposit_paid_on: '2026-11-26', payment_status: 'paid', paid_on: '2026-11-26', client_name: 'Hoboken Arts Council' },
    { id: 'montauk', title: 'Private party (Montauk)', event_date: '2026-11-12', status: 'completed', event_type: 'private', fee: 2200, deposit_amount: 700, deposit_paid: true, deposit_paid_on: '2026-10-22', payment_status: 'partial', client_name: 'Alex Rivera', quote_id: 'q-montauk', balance: { amount: 1500, due_date: '2026-11-12', invoice: { year: 2026, seq: 14, issuedOn: '2026-11-05' }, sent_at: '2026-11-05T10:00:00Z', paid_at: null } },
    { id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-12-06', status: 'confirmed', event_type: 'wedding', fee: 3600.5, deposit_amount: 960, deposit_paid: true, deposit_paid_on: '2026-11-01', payment_status: 'partial', client_name: 'Emma Parker', quote_id: 'q-wedding' },
  ],
  payouts: [
    { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: null },
    { event_id: 'fest', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 250.25, paid_at: '2026-11-27T10:00:00Z', paid_on: '2026-11-27', paid_method: 'zelle' },
    { event_id: 'montauk', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: '2026-11-14T10:00:00Z', paid_on: '2026-11-14', paid_method: 'venmo' },
  ],
  deputies: [],
  expenses: [
    { id: 'e1', event_id: 'montauk', date: '2026-11-11', title: 'Van rental', category: 'RENTAL', amount: 180 },
    { id: 'e2', event_id: null, date: '2026-11-12', title: 'Rehearsal room', category: 'RENT', amount: 320.33 },
  ],
});
const expected = moneyOverview(rows, { year: 2026, today: '2026-12-01' });
const usd = (v: number) => moneyWithCents(v, '$', 'en-US');
const tile = (id: string) => screen.getByTestId(`money-tile-${id}`);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  for (const m of Object.values(mocks)) if ('mockReset' in m) m.mockReset();
  mocks.plan.now = null;
  mocks.rows.mockResolvedValue({ data: rows, missing: false, error: null });
  setActiveCurrency('USD', 'band-1', true);
  document.documentElement.removeAttribute('data-bw-wide');
  document.documentElement.removeAttribute('data-bw-two-pane');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const dashboard = { eventStats: { totalRevenue: 7300.5, totalEvents: 9, confirmedEvents: 3, upcomingEvents: 1, revenueChange: 12 }, memberStats: { totalEarned: 850, revenueChange: 0 } } as any;
const open = (isAdmin: boolean) => render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} isAdmin={isAdmin} />);

/** The phone's folded rows (2.0): a tap opens one in place. */
const unfold = async (id: string) => {
  const card = await screen.findByTestId(id);
  const row = card.querySelector<HTMLElement>('button[aria-expanded="false"]');
  if (row) fireEvent.click(row);
  return card;
};

describe('Analytics: money overview (plan F6)', () => {
  it('an admin sees the six numbers of the module, cents only when there are some, instead of Total revenue', async () => {
    open(true);
    // One row on a phone: what is booked and collected, the six numbers a tap away.
    expect((await screen.findByTestId('money-overview')).textContent).toContain('$7,300.50 booked · $3,160.00 collected');
    await unfold('money-overview');
    // Review M6: two years back too, for the clients who still owe for an older gig.
    expect(mocks.rows).toHaveBeenCalledWith('band-1', '2024-01-01', '2026-12-31', { typedIncome: true });
    // Golden: 1500 + 2200 + 3600.50; fest and the two deposits; the rest; the fees; van + room; what is left.
    expect(expected.totals).toMatchObject({ booked: 7300.5, collected: 3160, toCollect: 4140.5, musicians: 850.25, expenses: 500.33, net: 5949.92 });
    for (const id of ['booked', 'collected', 'toCollect', 'musicians', 'expenses', 'net'] as const) {
      // F2 (Dec 28): one of them has cents, so all have them.
      expect(tile(id).textContent).toContain(expected.totals[id].toLocaleString('en-US', { minimumFractionDigits: 2 }));
    }
    expect(tile('booked').textContent).toContain('$7,300.50');
    expect(tile('net').textContent).toContain('$5,949.92');
    // Black is for the music display and what you tap: this one is only read, like the other five.
    expect(tile('net').className).toBe(tile('booked').className);
    expect(screen.queryByText('Total revenue')).toBeNull();
  });

  it('a plan with a window: why the numbers stop there is said without opening anything, once', async () => {
    mocks.plan.now = { enforced: true, plan: 'free', limits: { analytics_days: 30 } };
    open(true);
    await screen.findByTestId('money-overview');
    const note = screen.getByTestId('analytics-window');
    expect(note).toBeVisible();
    expect(note.textContent).toContain('Your plan shows the last 30 days.');
    await unfold('money-cash-chart');
    expect(screen.getAllByTestId('analytics-window')).toHaveLength(1);
  });

  it('profit per gig is the gig card’s band fund', async () => {
    open(true);
    const card = await unfold('money-profit');
    const row = within(card).getAllByTestId('money-profit-row').find((r) => r.textContent?.includes('Montauk'))!;
    expect(gigBandFund(2200, 300, [{ amount: 180 }])).toBe(1720);
    expect(row.textContent).toContain('$1,720');
    expect(row.textContent).toContain('Fee $2,200 − musicians $300 − expenses $180');
  });

  it('the month chart is on cash basis: money in and out by the day it was recorded', async () => {
    open(true);
    const chart = await unfold('money-cash-chart');
    const months = within(chart).getAllByTestId('money-cash-month');
    expect(months).toHaveLength(6);
    const nov = months[4];
    // In: fest 1500 (Nov 26) + wedding deposit 960 (Nov 1). Out: 250.25 + 300 payouts, 180 + 320.33 expenses.
    expect(nov.getAttribute('data-in')).toBe('2460');
    expect(nov.getAttribute('data-out')).toBe('1050.58');
    // The Montauk deposit came in October, before the gig.
    expect(months[3].getAttribute('data-in')).toBe('700');
    expect(chart.textContent).toContain(usd(moneyFlow(rows, { year: 2026, currency: 'USD' }).in));
    expect(chart.textContent).toContain(usd(moneyFlow(rows, { year: 2026, currency: 'USD' }).out));
  });

  it('money in, out and left are Money flow’s, typed entries in, and it opens from here (hub, Dec 22)', async () => {
    const sent = { ...rows, payouts: rows.payouts.map((p) => (p.userId === 'marta' ? { ...p, receivedAt: null } : p)), income: [{ id: 'i1', type: 'income' as const, eventId: null, date: '2026-11-20', title: 'T-shirts', category: 'MERCHANDISE', amount: 140, currency: null }] };
    mocks.rows.mockResolvedValue({ data: sent, missing: false, error: null });
    const onOpenMoneyFlow = vi.fn();
    render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} isAdmin onOpenMoneyFlow={onOpenMoneyFlow} />);
    const chart = await unfold('money-cash-chart');
    // 3,160 from clients + 140; 550.25 to musicians (250.25 not confirmed) + 500.33 of expenses.
    for (const text of ['$3,300', '$1,050.58', '$2,249.42', 'Left', 'Money out includes $250.25 sent to musicians and not received yet.']) expect(chart.textContent).toContain(text);
    expect((await unfold('money-musicians')).textContent).toContain('sent $250.25 · still owed $0');
    await unfold('money-overview');
    expect(tile('net').textContent).toContain('Expected profit');
    fireEvent.click(within(chart).getByRole('button', { name: 'Open Money flow' }));
    expect(onOpenMoneyFlow).toHaveBeenCalledTimes(1);
  });

  it('clients who owe: the late one first and marked, with its invoice number', async () => {
    open(true);
    const card = await screen.findByTestId('money-owing');
    const list = within(card).getAllByTestId('money-owing-row');
    expect(list).toHaveLength(2);
    expect(list[0].getAttribute('data-late')).toBe('true');
    expect(list[0].textContent).toContain('Alex Rivera');
    expect(list[0].textContent).toContain('$1,500');
    expect(list[0].textContent).toContain('19 days late');
    expect(list[0].textContent).toContain('INV-2026-014');
    expect(list[1].getAttribute('data-late')).toBe('false');
    expect(list[1].textContent).toContain('$2,640.50');
  });

  it('the reminder opens the existing final balance sheet and sends nothing by itself', async () => {
    open(true);
    const card = await screen.findByTestId('money-owing');
    fireEvent.click(within(card).getByRole('button', { name: 'Remind: Alex Rivera' }));
    expect((await screen.findByTestId('balance-sheet')).textContent).toBe('q-wedding');
    expect(mocks.sheet.mock.calls[0][0]).toMatchObject({ open: true, bandId: 'band-1', bandName: 'Velvet Static', eventId: 'montauk' });
    expect(mocks.markSent).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    // A gig whose balance was never asked offers to ask for it.
    expect(within(card).getByRole('button', { name: /^Request balance: / })).toBeTruthy();
  });

  it('musicians’ year totals add up to the Musicians tile', async () => {
    open(true);
    const card = await unfold('money-musicians');
    const people = within(card).getAllByTestId('money-musician-row');
    expect(people.map((p) => p.textContent)).toEqual([
      expect.stringContaining('Leo M.'),
      expect.stringContaining('Marta C.'),
    ]);
    expect(people[0].textContent).toContain('$600');
    expect(people[0].textContent).toContain('Received $300 · still owed $300');
    expect(card.textContent).toContain(usd(expected.totals.musicians));
  });

  it('plan F7: an admin opens "Exports & year-end" from Analytics', async () => {
    open(true);
    const card = await screen.findByTestId('money-exports');
    expect(screen.queryByTestId('year-end-sheet')).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: /^Exports & year-end/ }));
    expect((await screen.findByTestId('year-end-sheet')).textContent).toBe('band-1·Velvet Static');
  });

  it('privacy: a member sees none of it, and nothing is asked of the server for them', async () => {
    open(false);
    await screen.findByText('Total earned');
    await waitFor(() => expect(screen.getByTestId('member-stats')).toBeTruthy());
    expect(mocks.rows).not.toHaveBeenCalled();
    for (const id of ['money-overview', 'money-cash-chart', 'money-owing', 'money-profit', 'money-musicians', 'money-exports', 'year-end-sheet']) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByText('Exports & year-end')).toBeNull();
    expect(document.body.textContent).not.toContain('$7,300.50');
    expect(screen.queryByText('Clients owe you')).toBeNull();
    // UX audit 12-15 D-12: a member's change is their own pay, not the band's revenue.
    expect(screen.queryByText('Revenue vs previous period')).toBeNull();
    expect(screen.getByText('Your pay vs previous period')).toBeTruthy();
  });

  it('a database before 212: the admin keeps the older cards', async () => {
    mocks.rows.mockResolvedValue({ data: null, missing: true, error: null });
    open(true);
    await screen.findByText('Total revenue');
    await waitFor(() => expect(mocks.rows).toHaveBeenCalled());
    expect(screen.queryByTestId('money-overview')).toBeNull();
    expect(screen.getByText('Monthly breakdown')).toBeTruthy();
  });

  it('two columns: the parts are a list, the one picked stands beside it; a phone has one page', async () => {
    mocks.shell.now = 'rail';
    open(true);
    // A client owes: it is what stands beside the list from the start.
    const owing = await screen.findByTestId('money-row-owing');
    await waitFor(() => expect(owing.getAttribute('aria-current')).toBe('true'));
    expect(within(screen.getByTestId('money-pane')).getByTestId('money-owing')).toBeTruthy();
    fireEvent.click(screen.getByTestId('money-row-profit'));
    await waitFor(() => expect(within(screen.getByTestId('money-pane')).getByTestId('money-profit')).toBeTruthy());
    expect(screen.queryByTestId('money-owing')).toBeNull();
    expect(screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true')).toHaveLength(1);
    cleanup();
    mocks.shell.now = null;
    open(true);
    await screen.findByTestId('money-overview');
    expect(screen.queryByTestId('money-row-owing')).toBeNull();
  });
});

// Owner's rules, Dec 25: one thing is first, one lime button.
describe('Money: what comes first', () => {
  it('what clients owe is the first number; only its first row asks in lime', async () => {
    open(true);
    const owing = await screen.findByTestId('money-owing');
    // In dots, as the other first numbers; the only one on the page.
    const inDots = [...document.querySelectorAll('svg[role="img"]')].filter((el) => /[$€£]/.test(el.getAttribute('aria-label') ?? ''));
    expect(inDots).toHaveLength(1);
    expect(within(owing).getByTestId('money-head').contains(inDots[0])).toBe(true);
    const lime = screen.getAllByRole('button').filter((b) => b.className.split(' ').includes('bg-accent'));
    expect(lime.map((b) => b.textContent)).toEqual(['Remind']);
  });
});
