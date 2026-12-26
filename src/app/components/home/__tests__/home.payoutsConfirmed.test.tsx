/**
 * M1 (221) on Home and Analytics: a payout sent to me waits for my
 * "Received" (a reminder after 3 days); an admin is told when a musician has
 * not confirmed after 3 days, and that a gig's shares are locked until the
 * client has paid in full. Made-up gigs (New York area).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const payEventMembers = vi.fn();
vi.mock('@/lib/services/payouts', () => ({
  payEventMembers: (...a: unknown[]) => payEventMembers(...a),
  setMemberPayout: vi.fn(),
  isSharesLocked: (e: { code?: string } | null) => e?.code === 'BW221',
}));
const markEventPaid = vi.fn();
vi.mock('@/lib/services/eventMemberMoney', () => ({ markEventPaid: (...a: unknown[]) => markEventPaid(...a) }));
vi.mock('@/lib/appToast', () => ({ showAppToast: vi.fn() }));

import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import { AnalyticsPayoutsCard } from '@/app/components/dashboard/AnalyticsPayoutsCard';
import type { TurnItem } from '@/lib/yourTurn';
import type { GigPayouts } from '@/lib/payoutsDue';
import { setActiveCurrency } from '@/lib/currency';

afterEach(cleanup);
beforeEach(() => {
  payEventMembers.mockReset();
  markEventPaid.mockReset();
});

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onFollowUp: vi.fn(),
  onPractise: vi.fn(),
});

// Final total audit #4: a € gig in a band now priced in USD reads in €.
describe('Your turn: payouts in the gig’s currency', () => {
  it('owed, sent and not confirmed amounts use the gig’s currency', () => {
    setActiveCurrency('USD');
    const items: TurnItem[] = [
      { kind: 'received', id: 'r1', eventId: 'e1', title: 'Lisbon Jazz Night', date: '2026-12-06', amount: 250, reminder: false, sortKey: 'a', currency: 'EUR' },
      { kind: 'payout', id: 'p1', eventId: 'e2', title: 'Porto Club', date: '2026-12-07', total: 300, people: 1, sortKey: 'b', currency: 'EUR' },
    ];
    render(<YourTurnList items={items} isAdmin={false} handlers={handlers()} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('€250');
    expect(rows[1].textContent).toContain('€300');
    expect(rows.map((r) => r.textContent).join(' ')).not.toContain('$');
  });
});

describe('Your turn: payouts sent and confirmed', () => {
  it('a member: money sent to them, one tap to the gig to confirm', () => {
    const h = handlers();
    const items: TurnItem[] = [{ kind: 'received', id: 'r1', eventId: 'e1', title: 'Hudson Valley Wedding', date: '2026-12-06', amount: 250, reminder: false, sortKey: 'a' }];
    render(<YourTurnList items={items} isAdmin={false} handlers={h} />);
    const row = within(screen.getByTestId('your-turn')).getByRole('listitem');
    expect(row.textContent).toMatch(/250/);
    expect(row.textContent).toContain('Hudson Valley Wedding');
    expect(row.textContent).not.toMatch(/Still waiting/);
    fireEvent.click(within(row).getByRole('button', { name: /^Confirm: / }));
    // Final total audit #13: with the gig's date, so My money opens on its year.
    expect(h.onPay).toHaveBeenCalledWith('e1', '2026-12-06');
  });

  it('after 3 days the row is a reminder', () => {
    const items: TurnItem[] = [{ kind: 'received', id: 'r1', eventId: 'e1', title: 'Hudson Valley Wedding', date: '2026-12-06', amount: 250, reminder: true, sortKey: 'a' }];
    render(<YourTurnList items={items} isAdmin={false} handlers={handlers()} />);
    expect(screen.getByRole('listitem').textContent).toMatch(/Still waiting for your “Received”/);
  });

  it('an admin: who has not confirmed after 3 days, by gig', () => {
    const h = handlers();
    const items: TurnItem[] = [
      { kind: 'unconfirmed', id: 'u1', eventId: 'e1', title: 'Hudson Valley Wedding', date: '2026-12-06', total: 500, userIds: ['a', 'b'], sortKey: 'a' },
      { kind: 'unconfirmed', id: 'u2', eventId: 'e2', title: 'Brooklyn Rooftop', date: '2026-12-01', total: 250, userIds: ['a'], sortKey: 'b' },
    ];
    render(<YourTurnList items={items} isAdmin handlers={h} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[0].textContent).toContain('2 payouts not confirmed');
    expect(rows[0].textContent).toMatch(/500/);
    expect(rows[1].textContent).toContain('1 payout not confirmed');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Open: Hudson Valley Wedding, 2 payouts not confirmed' }));
    expect(h.onPay).toHaveBeenCalledWith('e1', '2026-12-06');
  });

  it('an admin: a musician who says it hasn’t arrived, by name, opens that gig’s payouts', () => {
    const h = handlers();
    const items: TurnItem[] = [{ kind: 'notArrived', id: 'n1', eventId: 'e1', userId: 'a', name: 'Sam O.', title: 'Hudson Valley Wedding', date: '2026-12-06', amount: 250, since: '2026-12-09T10:00:00Z', sortKey: 'a' }];
    render(<YourTurnList items={items} isAdmin handlers={h} />);
    const row = screen.getByRole('listitem');
    expect(row.textContent).toContain('Sam O.');
    expect(row.textContent).toMatch(/Says it hasn’t arrived · Dec\s9/);
    expect(row.textContent).toMatch(/250.*Hudson Valley Wedding/);
    expect(row.textContent).not.toContain('not confirmed');
    fireEvent.click(within(row).getByRole('button', { name: /^Open: Sam O\./ }));
    expect(h.onPay).toHaveBeenCalledWith('e1', '2026-12-06');
  });

  it('an admin: a locked gig says what it waits for instead of "Mark as sent"', () => {
    const h = handlers();
    const items: TurnItem[] = [{ kind: 'payout', id: 'p1', eventId: 'e1', title: 'Fall Fest', date: '2026-11-20', total: 1800, people: 4, locked: true, sortKey: 'a' }];
    render(<YourTurnList items={items} isAdmin handlers={h} />);
    const row = screen.getByRole('listitem');
    expect(row.textContent).toContain('Payouts locked');
    expect(row.textContent).toMatch(/Until the client has paid in full/);
    expect(within(row).queryByRole('button', { name: /^Mark as sent:/ })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Open: Fall Fest, Payouts locked' }));
    expect(h.onPay).toHaveBeenCalledWith('e1', '2026-11-20');
  });

  it('a member is never shown a lock', () => {
    const items: TurnItem[] = [{ kind: 'payout', id: 'p1', eventId: 'e1', title: 'Fall Fest', date: '2026-11-20', total: 250, people: 1, locked: true, sortKey: 'a' }];
    render(<YourTurnList items={items} isAdmin={false} handlers={handlers()} />);
    const row = screen.getByRole('listitem');
    expect(row.textContent).not.toMatch(/locked|client/i);
    expect(row.textContent).toMatch(/owed/);
  });
});

describe('Analytics "Payouts due": locked shares', () => {
  const gig = (over: Partial<GigPayouts>): GigPayouts => ({ eventId: 'e1', title: 'Fall Fest', date: '2026-11-20', total: 500, payouts: [{ userId: 'a', fee: 250 }, { userId: 'b', fee: 250 }], ...over });
  const people = { a: { name: 'Marta C.', initials: 'MC' }, b: { name: 'Jonah R.', initials: 'JR' } };

  it('a locked gig has no "Mark as sent", and says why', () => {
    render(<AnalyticsPayoutsCard gigs={[gig({ locked: true })]} people={people} />);
    expect(screen.queryByRole('button', { name: /^Mark as sent: / })).toBeNull();
    expect(screen.getByTestId('shares-locked').textContent).toBe('The client hasn’t paid yet. Mark the payment, then pay the band.');
  });

  it('"Mark as sent" goes through the function that checks the lock (221)', async () => {
    payEventMembers.mockResolvedValue({ data: [], error: null });
    render(<AnalyticsPayoutsCard gigs={[gig({})]} people={people} />);
    // 12-20 #175: through the sheet, "Confirm and tell them".
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm and tell them' }));
    await waitFor(() => expect(payEventMembers).toHaveBeenCalledWith('e1', expect.objectContaining({ paidOn: expect.any(String) })));
    expect(markEventPaid).not.toHaveBeenCalled();
  });

  it('refused because the client has not paid: the reason, not a generic error', async () => {
    payEventMembers.mockResolvedValue({ data: [], error: Object.assign(new Error('locked'), { code: 'BW221' }) });
    render(<AnalyticsPayoutsCard gigs={[gig({})]} people={people} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mark as sent: / }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm and tell them' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/client has not paid this gig in full/);
  });
});
