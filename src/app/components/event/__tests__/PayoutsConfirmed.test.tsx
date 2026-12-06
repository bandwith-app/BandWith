/**
 * M1 (migration 221): a payout is paid for real and confirmed by who gets it.
 *
 *   - the shares stay locked until the client has paid the gig in full
 *     (admins only: a member is never told about the client's payment);
 *   - "Pay" opens the member's own payment link with the amount and the
 *     note, or copies their details; the app never moves money;
 *   - marked by the admin it reads "Sent"; it is "Paid" only once the
 *     member taps "Received".
 *
 * Made-up people and gigs (New York area).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';

const openExternal = vi.fn(async (_url: string) => {});
vi.mock('@/lib/nativeFiles', () => ({ openExternal: (url: string) => openExternal(url) }));

import { PayoutSheet } from '../PayoutSheet';
import { FeePayoutsContent } from '../FeePayoutsContent';
import type { ResolvedMember } from '../parts';

const money = (n: number) => `$${n.toFixed(2)}`;
const member = (over: Partial<ResolvedMember>): ResolvedMember => ({ userId: 'u1', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 250, paidAt: null, ...over });
const base = { feeLabel: 'Band fee', feeValue: '$3,600', bandFund: 0, bandFundPct: null, paidSupported: true, receiptsOn: true, formatMoney: money };
const sent = { paidAt: '2026-11-28T20:00:00Z', paidMethod: 'zelle' as const, paidOn: '2026-11-28', receivedAt: null };

const writeText = vi.fn(async (_text: string) => {});
beforeEach(() => {
  localStorage.clear();
  openExternal.mockClear();
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});
afterEach(cleanup);

describe('Fee & payouts for admins: pay, sent, confirmed', () => {
  it('a musician still owed has a "Pay" button', () => {
    const onSetPaid = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin members={[member({})]} onSetPaid={onSetPaid} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pay Marta C.' }));
    expect(onSetPaid).toHaveBeenCalledWith('u1', true);
    expect(screen.queryByTestId('shares-locked')).toBeNull();
  });

  it('client not settled: the shares are locked and nobody can be paid', () => {
    const onSetPaid = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin locked members={[member({}), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR' })]} onSetPaid={onSetPaid} />);
    expect(screen.getByTestId('shares-locked').textContent).toMatch(/unlock when the client has paid in full/);
    const pay = screen.getByRole('button', { name: 'Pay Marta C.' }) as HTMLButtonElement;
    expect(pay.disabled).toBe(true);
    fireEvent.click(pay);
    expect(onSetPaid).not.toHaveBeenCalled();
  });

  it('a payout already sent stays correctable while the gig is locked', () => {
    const onSetPaid = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin locked members={[member({ ...sent })]} onSetPaid={onSetPaid} onEditPayout={() => {}} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Marta C. paid' }));
    expect(onSetPaid).toHaveBeenCalledWith('u1', false);
  });

  it('sent and not confirmed reads "Sent" and says it waits; confirmed reads "Paid"', () => {
    render(
      <FeePayoutsContent {...base} isAdmin members={[
        member({ ...sent }),
        member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent, paidMethod: 'venmo', receivedAt: '2026-11-29T15:00:00Z' }),
        member({ userId: 'u3', name: 'Dana K.', initials: 'DK' }),
      ]} onSetPaid={() => {}} />,
    );
    expect(screen.getByText('Sent · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getAllByText('Not confirmed yet')).toHaveLength(1);
    expect(screen.getByText('Paid · Venmo · Nov 28')).toBeTruthy();
    // Paid = confirmed: one of three.
    expect(screen.getByText('MUSICIANS · 1 OF 3 PAID')).toBeTruthy();
  });

  it('an admin paid by another admin confirms their own share from their row', () => {
    const onConfirmReceived = vi.fn();
    render(
      <FeePayoutsContent {...base} isAdmin viewerId="u1" members={[member({ ...sent }), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent })]}
        onSetPaid={() => {}} onConfirmReceived={onConfirmReceived} />,
    );
    const buttons = screen.getAllByRole('button', { name: 'Received' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onConfirmReceived).toHaveBeenCalled();
  });

  it('a database before 221 keeps the tick and "paid" closed', () => {
    render(<FeePayoutsContent {...base} receiptsOn={false} isAdmin members={[member({ paidAt: 'T', paidMethod: 'zelle', paidOn: '2026-11-28' }), member({ userId: 'u2', name: 'Jonah R.' })]} onSetPaid={() => {}} />);
    expect(screen.getByText('Paid · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Jonah R. paid' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pay Jonah R.' })).toBeNull();
  });
});

describe('Fee & payouts for a member: "Received"', () => {
  const own = (over: Partial<ResolvedMember>) => (
    <FeePayoutsContent {...base} isAdmin={false} feeLabel="Your assigned fee" feeValue="$250" members={[member({ userId: 'me', name: 'Me', ...over })]}
      ownPayout={{ ...member(over) }} onConfirmReceived={onConfirm} />
  );
  const onConfirm = vi.fn();
  beforeEach(() => onConfirm.mockClear());

  it('sent: the member reads how and when, and confirms with "Received"', () => {
    render(own({ ...sent, paidNote: 'Sent after the gig' }));
    expect(screen.getByText('Sent · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByText('Tap when the money has arrived.')).toBeTruthy();
    expect(screen.queryByText('PAID')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Received' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('confirmed: paid, nothing left to tap', () => {
    render(own({ ...sent, receivedAt: '2026-11-29T15:00:00Z' }));
    expect(screen.getByText('Paid · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByText('PAID')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Received' })).toBeNull();
  });

  it('a member is never told whether the client has paid', () => {
    render(
      <FeePayoutsContent {...base} isAdmin={false} locked feeLabel="Your assigned fee" feeValue="$250" members={[member({ userId: 'me', name: 'Me' })]} ownPayout={{ ...member({}) }} />,
    );
    expect(screen.queryByTestId('shares-locked')).toBeNull();
    expect(screen.queryByText(/client/i)).toBeNull();
  });
});

describe('the payout sheet: pay with the member’s own method', () => {
  const pay = (pref: { method: any; handle: string | null } | null) => ({ name: 'Marta C.', pref, amount: 250, currency: 'USD', note: 'Hudson Valley Wedding · Dec 6' });
  const sheet = (pref: { method: any; handle: string | null } | null, onConfirm = vi.fn()) =>
    render(<PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-07" onConfirm={onConfirm} pay={pay(pref)} awaitsReceipt />);

  it('Venmo: "Open and pay" opens the link with the amount and the note', () => {
    sheet({ method: 'venmo', handle: '@marta-c' });
    const block = within(screen.getByTestId('pay-block'));
    expect(block.getByText('Venmo · marta-c')).toBeTruthy();
    fireEvent.click(block.getByRole('button', { name: 'Open and pay' }));
    expect(openExternal).toHaveBeenCalledTimes(1);
    const url = new URL(openExternal.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://venmo.com/');
    expect(url.searchParams.get('recipients')).toBe('marta-c');
    expect(url.searchParams.get('amount')).toBe('250');
    expect(url.searchParams.get('note')).toBe('Hudson Valley Wedding · Dec 6');
    // The method is the one the money goes with.
    expect(screen.getByRole('button', { name: 'Venmo' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('PayPal: paypal.me/<user>/<amount>', () => {
    sheet({ method: 'paypal', handle: 'paypal.me/martac' });
    fireEvent.click(screen.getByRole('button', { name: 'Open and pay' }));
    expect(openExternal).toHaveBeenCalledWith('https://paypal.me/martac/250USD');
  });

  it('Zelle: "Copy and pay" copies who is paid; the amount and the note are one tap away', async () => {
    sheet({ method: 'zelle', handle: 'marta@example.com' });
    const block = within(screen.getByTestId('pay-block'));
    fireEvent.click(block.getByRole('button', { name: 'Copy and pay' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('marta@example.com'));
    expect(openExternal).not.toHaveBeenCalled();
    await block.findByText(/Copied/);
    fireEvent.click(block.getByRole('button', { name: 'Copy the amount' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('250'));
    fireEvent.click(block.getByRole('button', { name: 'Copy the note' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Hudson Valley Wedding · Dec 6'));
  });

  it('Revolut: the link has no amount, so the amount is copied with it', async () => {
    sheet({ method: 'revolut', handle: 'martac' });
    fireEvent.click(screen.getByRole('button', { name: 'Open and pay' }));
    expect(openExternal).toHaveBeenCalledWith('https://revolut.me/martac');
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('250'));
  });

  it('cash: nothing to open or copy, marked by hand', () => {
    sheet({ method: 'cash', handle: null });
    const block = within(screen.getByTestId('pay-block'));
    expect(block.getByText('Cash')).toBeTruthy();
    expect(block.queryByRole('button', { name: 'Open and pay' })).toBeNull();
    expect(block.queryByRole('button', { name: 'Copy and pay' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cash' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('no preference yet: says so and still records by hand', () => {
    const onConfirm = vi.fn();
    sheet(null, onConfirm);
    expect(screen.getByTestId('pay-block').textContent).toMatch(/has not said how they want to be paid/);
    fireEvent.click(screen.getByRole('button', { name: 'Cash' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid' }));
    expect(onConfirm).toHaveBeenCalledWith({ method: 'cash', paidOn: '2026-12-07', note: null });
  });

  it('says the payout closes when the musician confirms', () => {
    sheet(null);
    expect(screen.getByText(/It closes when they tap “Received”/)).toBeTruthy();
  });

  it('the other methods are one tap away, with none for a single country left out', () => {
    sheet(null);
    expect(screen.queryByRole('button', { name: 'Bizum' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More methods' }));
    for (const m of ['Cash App', 'Interac', 'Bizum', 'Satispay', 'Revolut', 'Wise', 'PayID', 'UPI', 'Other']) expect(screen.getByRole('button', { name: m })).toBeTruthy();
  });

  it('marking everyone at once has no pay block', () => {
    render(<PayoutSheet open onClose={() => {}} who="4 musicians" amount="$1,000.00" today="2026-12-07" onConfirm={() => {}} awaitsReceipt />);
    expect(screen.queryByTestId('pay-block')).toBeNull();
  });
});
