/**
 * UX audit 12-15, money words and safety on a gig's Fee & payouts.
 *
 *   D-5  with receipts on, marking a payout only sends it: "Mark as sent",
 *        and the header counts sent and confirmed apart; "Mark all" records
 *        no single method for everyone.
 *   D-6  a marked payout has no one-tap toggle that wipes it (and the
 *        musician's "Received"): undo lives in Payout details.
 *   D-7  one word for "not paid yet": COMING UP before the gig, OWED after
 *        (PENDING is the RSVP word).
 *   D-10 the expense's text field is its description, the amount has the
 *        currency in front, and a mileage row says Mileage.
 *
 * Made-up people and gigs (New York area).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async () => {}) }));
vi.mock('@/lib/services/transactions', () => ({ addGigExpense: vi.fn(async () => ({ error: null })) }));

import { PayoutSheet } from '../PayoutSheet';
import { FeePayoutsContent } from '../FeePayoutsContent';
import { GigExpenseSheet } from '../GigExpenseSheet';
import type { ResolvedMember } from '../parts';
import { getActiveSymbol } from '@/lib/currency';

const money = (n: number) => `$${n.toFixed(2)}`;
const member = (over: Partial<ResolvedMember>): ResolvedMember => ({ userId: 'u1', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 250, paidAt: null, ...over });
const base = { feeLabel: 'Band fee', feeValue: '$3,600', bandFund: 0, bandFundPct: null, paidSupported: true, receiptsOn: true, formatMoney: money };
const sent = { paidAt: '2026-11-28T20:00:00Z', paidMethod: 'zelle' as const, paidOn: '2026-11-28', receivedAt: null };

afterEach(cleanup);

describe('D-5: sent is not paid', () => {
  it('the header counts sent and confirmed apart', () => {
    render(
      <FeePayoutsContent {...base} isAdmin onSetPaid={() => {}} onEditPayout={() => {}} members={[
        member({ ...sent }),
        member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent, receivedAt: '2026-11-29T15:00:00Z' }),
        member({ userId: 'u3', name: 'Dana K.', initials: 'DK' }),
      ]} />,
    );
    expect(screen.getByText('MUSICIANS · 1 SENT · 1 CONFIRMED OF 3')).toBeTruthy();
  });

  it('with receipts on, the sheet marks it sent', () => {
    render(<PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-07" onConfirm={() => {}} awaitsReceipt />);
    expect(screen.getAllByText('Mark as sent').length).toBeGreaterThan(0);
    expect(screen.queryByText('Mark as paid')).toBeNull();
  });

  it('marking everyone at once records no single method', () => {
    const onConfirm = vi.fn();
    render(<PayoutSheet open onClose={() => {}} who="4 musicians" amount="$1,000.00" today="2026-12-07" onConfirm={onConfirm} awaitsReceipt bulk />);
    expect(screen.queryByText('How it was paid')).toBeNull();
    expect(screen.getByText('Each musician’s payout is recorded without a method: edit one to add how you paid it.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark as sent' }).slice(-1)[0]);
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ method: null }));
  });
});

describe('D-6: no one-tap undo', () => {
  it('a marked payout has no toggle; its line opens Payout details', () => {
    const onSetPaid = vi.fn();
    const onEditPayout = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin members={[member({ ...sent })]} onSetPaid={onSetPaid} onEditPayout={onEditPayout} />);
    expect(screen.queryByRole('switch', { name: 'Marta C. paid' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit the payout of Marta C.' }));
    expect(onEditPayout).toHaveBeenCalledWith('u1');
    expect(onSetPaid).not.toHaveBeenCalled();
  });

  it('Payout details has "Undo this payout"', () => {
    const onUndo = vi.fn();
    render(
      <PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-07" editing initial={{ method: 'zelle', paidOn: '2026-11-28', note: null }} onConfirm={() => {}} onUndo={onUndo} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo this payout' }));
    expect(onUndo).toHaveBeenCalled();
  });
});

describe('D-7: one word for not paid yet', () => {
  it('before the gig, locked: coming up on every row, nothing to press; unlocked, a quieter button', () => {
    const list = [member({ userId: 'a', name: 'Nora Lane' }), member({ userId: 'b', name: 'Marcus Reed' })];
    const locked = render(<FeePayoutsContent {...base} isAdmin members={list} receiptsOn locked gigAhead onSetPaid={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /^Mark as sent/ })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getAllByText('COMING UP')).toHaveLength(2);
    expect(screen.queryByText(/PAYOUTS DUE/)).toBeNull();
    locked.unmount();
    render(<FeePayoutsContent {...base} isAdmin members={list} receiptsOn gigAhead onSetPaid={vi.fn()} />);
    for (const b of screen.getAllByRole('button', { name: /^Mark as sent/ })) expect(b.getAttribute('data-variant')).toBe('outline');
  });

  it('a member’s own unpaid fee reads COMING UP before the gig and OWED after it', () => {
    const own = member({ userId: 'me' });
    const ahead = render(<FeePayoutsContent {...base} isAdmin={false} members={[own]} ownPaidAt={null} gigAhead />);
    expect(screen.getByText('COMING UP')).toBeTruthy();
    expect(screen.queryByText('PENDING')).toBeNull();
    ahead.unmount();
    render(<FeePayoutsContent {...base} isAdmin={false} members={[own]} ownPaidAt={null} gigAhead={false} />);
    expect(screen.getByText('OWED')).toBeTruthy();
  });
});

describe('D-10: gig expenses', () => {
  it('Description, not Note; the amount has the currency', () => {
    render(<GigExpenseSheet open onClose={() => {}} onSaved={() => {}} bandId="b" eventId="e" date="2026-12-12" fee={3600} unit="mi" formatMoney={money} />);
    fireEvent.click(screen.getByRole('button', { name: 'Parking & tolls' }));
    expect(screen.getByLabelText('Description (optional)')).toBeTruthy();
    expect(screen.queryByLabelText('Note (optional)')).toBeNull();
    const amount = screen.getByLabelText('Amount');
    expect(amount.parentElement?.textContent).toContain(getActiveSymbol());
  });

  it('a mileage row with no distance says Mileage', () => {
    render(
      <FeePayoutsContent {...base} isAdmin members={[]} onAddExpense={() => {}}
        expenses={[{ id: 'x1', title: 'Drive to Montclair', amount: 40, category: 'TRAVEL', distance: null, distance_unit: null, distance_rate: null } as any]} />,
    );
    expect(screen.getByText('Mileage')).toBeTruthy();
    expect(screen.queryByText('Travel')).toBeNull();
  });
});

describe('2.0: the same words in the list and in the sheet, and one main button', () => {
  it('an admin marking their own payout reads "Mark as sent" too, with nobody else to confirm it', () => {
    render(<PayoutSheet open onClose={() => {}} who="Leo M." amount="$300.00" today="2026-12-07" onConfirm={() => {}} />);
    expect(screen.getAllByText('Mark as sent').length).toBe(2); // title and button
    expect(screen.queryByText('Mark as paid')).toBeNull();
    expect(screen.queryByText(/It closes when they tap/)).toBeNull();
  });

  it('with payouts due, no row is lime: "Mark all as sent" under the list is; with none due, "Received" is', () => {
    const lime = () => screen.getAllByRole('button').filter((b) => /\bbg-accent\b/.test(b.className)).map((b) => b.textContent);
    const own = member({ userId: 'me', name: 'Leo M.', initials: 'LM', ...sent });
    const page = render(<FeePayoutsContent {...base} isAdmin viewerId="me" onConfirmReceived={() => {}} onSetPaid={() => {}} members={[own, member({}), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR' })]} />);
    expect(screen.getAllByRole('button', { name: /^Mark as sent: / })).toHaveLength(2);
    expect(lime()).toEqual([]);
    page.rerender(<FeePayoutsContent {...base} isAdmin viewerId="me" onConfirmReceived={() => {}} onSetPaid={() => {}} members={[own, member({ ...sent })]} />);
    expect(lime()).toEqual(['Received']);
  });

  // Two real accounts on a past gig, Dec 25: the leader with no fee made it "Payouts due · 3", Home said 2.
  it('who has no fee is in the list, and is not counted nor marked as sent', () => {
    render(<FeePayoutsContent {...base} isAdmin viewerId="me" onSetPaid={() => {}} members={[member({ userId: 'me', name: 'Leo M.', initials: 'LM', fee: 0 }), member({}), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', fee: 200 })]} />);
    expect(screen.getByTestId('payouts-total').textContent).toBe('PAYOUTS DUE · 2$450.00');
    expect(screen.getByText('MUSICIANS · 0 SENT · 0 CONFIRMED OF 2')).toBeTruthy();
    expect(screen.getByText(/Leo M\./)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Mark as sent: / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Mark as sent: Marta C.', 'Mark as sent: Jonah R.']);
  });

  it('nobody with a fee: nothing "all sent"', () => {
    render(<FeePayoutsContent {...base} isAdmin onSetPaid={() => {}} members={[member({ fee: 0 })]} />);
    expect(screen.queryByTestId('shares-all-sent')).toBeNull();
    expect(screen.queryByTestId('payouts-total')).toBeNull();
  });
});
