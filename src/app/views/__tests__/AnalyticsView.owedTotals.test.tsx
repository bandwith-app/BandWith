/**
 * Cases 178 and 180 (feedback 12-20) in Analytics:
 * - 178: a client who owes leads to the gig. A row with no quote had no
 *   action and no row could be tapped; the balance sheet opened from here had
 *   no "Set up payments" while the one opened from the gig had it.
 * - 180: one total per currency. A euro gig of a dollar band went into
 *   "Booked" as dollars and its row read "Fee $…".
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  rows: vi.fn(),
  rpc: vi.fn(),
  sheet: vi.fn(),
  markSent: vi.fn(),
  email: vi.fn(),
}));
const pose = vi.hoisted(() => ({ laptop: false }));

vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, gte: () => chain, lte: () => chain, in: () => chain, or: () => chain, order: () => chain, limit: () => chain, then: (f: any) => Promise.resolve({ data: [], error: null }).then(f) };
  return { supabase: { from: () => chain, rpc: mocks.rpc, functions: { invoke: vi.fn() } } };
});
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'leo', instrument: 'Guitar', profile: { full_name: 'Leo M.' } }] } }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'leo' } }) }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null }));
vi.mock('@/app/hooks/useData', () => ({ useDashboardData: () => ({ data: null, loading: false }) }));
vi.mock('@/app/hooks/usePayoutsDue', () => ({ usePayoutsStatus: () => ({ due: [], awaiting: [] }) }));
vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: [], error: null }) }));
vi.mock('@/lib/services/bands', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bands')>()), getBandMembers: async () => ({ data: [], error: null }) }));
vi.mock('@/app/components/dashboard/MemberStatsCard', async (orig) => {
  const Real = (await orig<typeof import('@/app/components/dashboard/MemberStatsCard')>()).MemberStatsCard;
  return { MemberStatsCard: (p: React.ComponentProps<typeof Real>) => <div data-testid="member-stats"><Real {...p} /></div> };
});
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
vi.mock('@/app/components/duo/FoldSplit', () => ({ useLaptopPose: () => pose.laptop }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/eventMemberMoney', () => ({ getEventMemberMoney: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: mocks.rows }));
vi.mock('@/app/components/event/QuoteSections', () => ({
  useLinkedQuote: () => ({ quote: { id: 'q-wedding', status: 'ACCEPTED' }, loading: false, error: null }),
  fetchLinkedQuote: async () => ({ id: 'q-wedding', status: 'ACCEPTED' }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  // Review M1: like the real sheet, it holds its draft in its own state and shows only while open.
  BalanceRequestSheet: (props: any) => {
    mocks.sheet(props);
    const [draft, setDraft] = React.useState('');
    return props.open ? (
      <div data-testid="balance-sheet">
        {props.quote.id}
        <input aria-label="Note to the client (optional)" value={draft} onChange={(e) => setDraft(e.target.value)} />
      </div>
    ) : null;
  },
}));
vi.mock('@/app/components/money/YearEndSheet', () => ({
  YearEndSheet: (props: any) => (props.open ? <div data-testid="year-end-sheet">{props.bandId}·{props.bandName}</div> : null),
}));
vi.mock('@/lib/services/quoteLinks', () => ({ markQuoteBalanceSent: mocks.markSent, sendQuoteBalanceEmail: mocks.email }));

vi.setConfig({ testTimeout: 30_000 });

import { AnalyticsView } from '../AnalyticsView';
import { parseOverviewRows } from '@/lib/moneyOverview';
import { setActiveCurrency } from '@/lib/currency';

const NOW = new Date(2026, 11, 1, 12, 0);
const rows = parseOverviewRows({
  gigs: [
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-11-25', status: 'completed', event_type: 'festival', currency: 'USD', fee: 1500, payment_status: 'paid', paid_on: '2026-11-26', client_name: 'Hoboken Arts Council' },
    // No quote: before 178 the row had no action at all.
    { id: 'montauk', title: 'Private party (Montauk)', event_date: '2026-11-12', status: 'completed', event_type: 'private', currency: 'USD', fee: 2200, deposit_amount: 700, deposit_paid: true, deposit_paid_on: '2026-10-22', payment_status: 'partial', client_name: 'Alex Rivera' },
    { id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-12-06', status: 'confirmed', event_type: 'wedding', currency: 'USD', fee: 3200, deposit_amount: 960, deposit_paid: true, deposit_paid_on: '2026-11-01', payment_status: 'partial', client_name: 'Emma Parker', quote_id: 'q-wedding' },
    // 180: a gig saved in euros, in a dollar band.
    { id: 'lyon', title: 'Festival Lyon', event_date: '2026-10-17', status: 'completed', event_type: 'festival', currency: 'EUR', fee: 2100, deposit_amount: 600, deposit_paid: true, deposit_paid_on: '2026-09-20', payment_status: 'partial', client_name: 'Festival Lyon' },
  ],
  payouts: [
    { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 300, paid_at: null },
    { event_id: 'lyon', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 250, paid_at: null },
  ],
  deputies: [],
  expenses: [],
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.rows.mockResolvedValue({ data: rows, missing: false, error: null });
  setActiveCurrency('USD', 'band-1', true);
  document.documentElement.removeAttribute('data-bw-wide');
  document.documentElement.removeAttribute('data-bw-two-pane');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const dashboard = { eventStats: { totalRevenue: 6900, totalEvents: 9, confirmedEvents: 3, upcomingEvents: 1, revenueChange: 12 }, memberStats: { totalEarned: 850, revenueChange: 0 } } as any;
const onOpenEvent = vi.fn();
const onOpenBandSettings = vi.fn();
const open = () => render(<AnalyticsView onClose={() => {}} dashboardData={dashboard} isAdmin onOpenEvent={onOpenEvent} onOpenBandSettings={onOpenBandSettings} />);
const owingRow = (card: HTMLElement, name: string) => within(card).getAllByTestId('money-owing-row').find((r) => r.textContent?.includes(name))!;

/** The phone's folded rows (2.0): a tap opens one in place. */
const unfold = async (id: string) => {
  const card = await screen.findByTestId(id);
  const row = card.querySelector<HTMLElement>('button[aria-expanded="false"]');
  if (row) fireEvent.click(row);
  return card;
};

describe('178: clients who owe lead to the gig', () => {
  beforeEach(() => {
    onOpenEvent.mockReset();
    onOpenBandSettings.mockReset();
  });

  it('a client with no quote: "Open the gig" opens it', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    const row = owingRow(card, 'Alex Rivera');
    fireEvent.click(within(row).getByRole('button', { name: /^Open the gig: Alex Rivera/ }));
    expect(onOpenEvent).toHaveBeenCalledWith('montauk');
  });

  it('a tap anywhere on a row opens the gig', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    fireEvent.click(within(owingRow(card, 'Emma Parker')).getByText('Emma Parker'));
    expect(onOpenEvent).toHaveBeenCalledWith('wedding');
    expect(mocks.sheet).not.toHaveBeenCalled();
  });

  it('a client with a quote keeps "Ask for the balance"; the sheet offers "Set up payments" as from the gig', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    fireEvent.click(within(owingRow(card, 'Emma Parker')).getByRole('button', { name: 'Ask for the balance: Emma Parker' }));
    await screen.findByTestId('balance-sheet');
    expect(onOpenEvent).not.toHaveBeenCalled();
    const props = mocks.sheet.mock.calls[mocks.sheet.mock.calls.length - 1][0];
    expect(typeof props.onOpenPricing).toBe('function');
    props.onOpenPricing();
    expect(onOpenBandSettings).toHaveBeenCalled();
  });

  // Review M1 (183): from the gig and the quote, the balance sheet comes back after Pricing; from
  // Analytics it did not (Pricing opened with nothing to return to).
  it('after "Set up payments", the balance sheet opens again when Pricing closes', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    fireEvent.click(within(owingRow(card, 'Emma Parker')).getByRole('button', { name: 'Ask for the balance: Emma Parker' }));
    await screen.findByTestId('balance-sheet');
    const props = mocks.sheet.mock.calls[mocks.sheet.mock.calls.length - 1][0];
    act(() => props.onOpenPricing());
    // The sheet closes while Pricing is open…
    await waitFor(() => expect(screen.queryByTestId('balance-sheet')).toBeNull());
    const afterClose = onOpenBandSettings.mock.calls[0]?.[0];
    expect(typeof afterClose).toBe('function');
    // …and Pricing closing (saved or not) brings it back, for the same client.
    act(() => afterClose());
    expect((await screen.findByTestId('balance-sheet')).textContent).toContain('q-wedding');
    expect(mocks.sheet.mock.calls[mocks.sheet.mock.calls.length - 1][0].eventId).toBe('wedding');
  });

  // Review M1 (183): the sheet was unmounted while Pricing was open, so what the admin had typed was gone on the way back.
  it('back from Pricing, the balance sheet still has what was typed, and is told it is the way back', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    fireEvent.click(within(owingRow(card, 'Emma Parker')).getByRole('button', { name: 'Ask for the balance: Emma Parker' }));
    const note = (await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'Thanks! Pay by Friday, please.' } });
    const before = mocks.sheet.mock.calls[mocks.sheet.mock.calls.length - 1][0];
    act(() => before.onOpenPricing());
    await waitFor(() => expect(screen.queryByTestId('balance-sheet')).toBeNull());
    act(() => onOpenBandSettings.mock.calls[0][0]());
    expect(((await screen.findByLabelText('Note to the client (optional)')) as HTMLInputElement).value).toBe('Thanks! Pay by Friday, please.');
    const after = mocks.sheet.mock.calls[mocks.sheet.mock.calls.length - 1][0];
    expect(after.open).toBe(true);
    expect(after.resume).not.toBe(before.resume);
  });

  it('a profit row opens its gig too', async () => {
    open();
    const card = await unfold('money-profit');
    fireEvent.click(within(card).getByRole('button', { name: /^Summer Fest Opening/ }));
    expect(onOpenEvent).toHaveBeenCalledWith('fest');
  });
});

describe('180: one total per currency in Analytics', () => {
  it('Booked in dollars never takes in the euro gig; the euros have their own Booked', async () => {
    open();
    await unfold('money-overview');
    // 1500 + 2200 + 3200, never + 2100.
    expect(screen.getByTestId('money-tile-booked').textContent).toContain('$6,900');
    const eur = screen.getByTestId('money-other-EUR');
    expect(within(eur).getByTestId('money-other-booked').textContent).toContain('€2,100');
    expect(within(eur).getByTestId('money-other-toCollect').textContent).toContain('€1,500');
  });

  it('the euro gig reads its fee in euros', async () => {
    open();
    const card = await unfold('money-profit');
    const row = within(card).getAllByTestId('money-profit-row').find((r) => r.textContent?.includes('Festival Lyon'))!;
    expect(row.textContent).toContain('Fee €2,100');
    expect(row.textContent).not.toContain('$');
  });

  it('clients who owe: one total per currency, each row in its own', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    expect(owingRow(card, 'Festival Lyon').textContent).toContain('€1,500');
    // Montauk 1500 + wedding 2240; the euros apart.
    const head = card.querySelector('h2')!.parentElement!;
    // The first one is in dots: a picture that says its amount.
    expect(within(head).getByRole('img', { name: '$3,740' })).toBeTruthy();
    expect(head.textContent).toContain('€1,500');
  });

  it('a musician’s euro fees are not in their dollar total', async () => {
    open();
    const card = await unfold('money-musicians');
    const leo = within(card).getAllByTestId('money-musician-row')[0];
    expect(leo.textContent).toContain('$300');
    expect(leo.textContent).toContain('€250');
    expect(leo.textContent).not.toContain('$550');
  });
});

// Dec 26: the same order everywhere, on the Duo as a laptop too.
describe('the Duo as a laptop', () => {
  beforeEach(() => {
    pose.laptop = true;
  });
  afterEach(() => {
    pose.laptop = false;
  });
  it('what clients owe is on the upright half, with the year under it; its rows open the flat one', async () => {
    open();
    const list = await screen.findByTestId('money-owing');
    const upright = document.querySelector('.bw-hub-fold') as HTMLElement;
    expect(within(upright).getByRole('heading', { name: 'Clients owe you' })).toBeTruthy();
    expect(within(upright).getByRole('img').getAttribute('aria-label')).toMatch(/^\$/);
    // Said once, and no row up there.
    expect(screen.getAllByRole('heading', { name: 'Clients owe you' })).toHaveLength(1);
    expect(within(upright).queryByTestId('money-owing-row')).toBeNull();
    expect(within(list).getAllByTestId('money-owing-row').length).toBeGreaterThan(0);
    const year = screen.getByTestId('money-overview');
    // The first number of the page is the clients', the year's six come second; half of it isn't left empty.
    expect(upright.contains(year)).toBe(true);
    expect(within(upright).getByRole('img').compareDocumentPosition(year) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('nobody owes: the whole part is up there, once', async () => {
    mocks.rows.mockResolvedValue({ data: { ...rows, gigs: rows.gigs.map((g) => ({ ...g, paymentStatus: 'paid' })) }, missing: false, error: null });
    open();
    expect(await screen.findAllByText('Nobody owes the band right now.')).toHaveLength(1);
    expect(document.querySelector('.bw-hub-fold')!.textContent).toContain('Nobody owes the band right now.');
  });
});

describe('review L3 and L7: the musicians card', () => {
  it('L7: a musician paid only on gigs in euros has no "$0" line, only their euros', async () => {
    mocks.rows.mockResolvedValue({ data: { ...rows, payouts: [...rows.payouts, { eventId: 'lyon', userId: 'nina', name: 'Nina K.', status: 'confirmed', fee: 400, paidAt: null, paidOn: null, method: null }] }, missing: false, error: null });
    open();
    const card = await unfold('money-musicians');
    const nina = within(card).getAllByTestId('money-musician-row').find((r) => r.textContent?.includes('Nina K.'))!;
    expect(nina.textContent).toContain('€400');
    expect(nina.textContent).not.toContain('$');
    // Leo has both: his dollars, and his euros apart.
    const leo = within(card).getAllByTestId('money-musician-row').find((r) => r.textContent?.includes('Leo M.'))!;
    expect(leo.textContent).toContain('Received $0 · still owed $300');
    expect(leo.textContent).toContain('€250');
  });

  it('L3: totals in several currencies wrap under their title (320 px), and never split a number', async () => {
    open();
    const card = await screen.findByTestId('money-owing');
    const head = within(card).getByTestId('money-head');
    expect(within(head).getByRole('heading', { name: 'Clients owe you' })).toBeTruthy();
    // The first currency in dots, the next in words under it: both told.
    expect(within(head).getByRole('img').getAttribute('aria-label')).toMatch(/^\$/);
    expect(head.textContent).toContain('€1,500');
    expect(head.innerHTML).not.toContain('truncate');
  });
});
