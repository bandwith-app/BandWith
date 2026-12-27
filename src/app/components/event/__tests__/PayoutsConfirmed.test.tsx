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
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';

const openExternal = vi.fn(async (_url: string) => {});
vi.mock('@/lib/nativeFiles', () => ({ openExternal: (url: string) => openExternal(url) }));

import { PayoutSheet } from '../PayoutSheet';
import { FeePayoutsContent } from '../FeePayoutsContent';
import { StatementGigList } from '../StatementSheet';
import type { ResolvedMember } from '../parts';

// These gigs are of late 2026: read in December, whatever day the tests run (in January a date says its year).
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T17:00:00Z') }); });
afterAll(() => { vi.useRealTimers(); });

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
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent: Marta C.' }));
    expect(onSetPaid).toHaveBeenCalledWith('u1', true);
    expect(screen.queryByTestId('shares-locked')).toBeNull();
  });

  it('rows that could not be read again: they stay, say so, and nothing on them pays, confirms or closes', () => {
    const [onSetPaid, onEditPayout, onConfirmReceived, onCloseUnconfirmed] = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const members = [member({}), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent }), member({ userId: 'u3', name: 'Lena P.', initials: 'LP', ...sent, paidAt: '2026-10-01T20:00:00Z' })];
    const all = { ...base, isAdmin: true, old: true, viewerId: 'u2', onSetPaid, onEditPayout, onConfirmReceived, onCloseUnconfirmed, now: new Date('2026-12-22T12:00:00Z') };
    const page = render(<FeePayoutsContent {...all} members={members} />);
    expect(screen.getByTestId('payouts-old')).toHaveTextContent(/may be out of date/);
    expect(screen.getByText(/Marta C\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as sent: Marta C.' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Received' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close the payout of Lena P.' })).toBeDisabled();
    screen.getAllByRole('button').forEach((b) => fireEvent.click(b));
    // Before 221: the tick.
    page.rerender(<FeePayoutsContent {...all} receiptsOn={false} members={[member({})]} />);
    expect(screen.getByRole('switch', { name: 'Received: Marta C.' })).toBeDisabled();
    // The musician's own.
    page.rerender(<FeePayoutsContent {...all} isAdmin={false} members={[]} ownPayout={member(sent)} />);
    expect(screen.getByRole('button', { name: 'Received' })).toBeDisabled();
    for (const f of [onSetPaid, onEditPayout, onConfirmReceived, onCloseUnconfirmed]) expect(f).not.toHaveBeenCalled();
  });

  it('the payout sheet already open when they could not be read again: it waits', () => {
    const [onConfirm, onUndo] = [vi.fn(), vi.fn()];
    const sheet = { open: true, onClose: vi.fn(), who: 'Marta C.', amount: '$250.00', today: '2026-12-22', onConfirm, onUndo };
    const page = render(<PayoutSheet {...sheet} old awaitsReceipt />);
    expect(screen.getByText(/may be out of date/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as sent' })).toBeDisabled();
    page.rerender(<PayoutSheet {...sheet} old editing />);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo this payout' })).toBeDisabled();
    page.rerender(<PayoutSheet {...sheet} editing />);
    // Nothing changed yet: Save waits (12-26).
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Paid after the show' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  // Dec 26: a switched-off "Mark as sent" on every line looked like something to press.
  it('played and not paid by the client: says what to do, names and amounts only', () => {
    const onMarkPaid = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin locked client={{ paid: false, onMarkPaid }} members={[member({}), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR' })]} onSetPaid={vi.fn()} />);
    expect(screen.queryByTestId('shares-locked')).toBeNull();
    expect(screen.getByTestId('client-payment').textContent).toContain('The client hasn’t paid yet. Mark the payment, then pay the band.');
    expect(screen.queryByRole('button', { name: /Mark as sent/ })).toBeNull();
    expect(screen.getByText(/Jonah R\./)).toBeTruthy();
    const mark = screen.getByRole('button', { name: 'Mark as paid' });
    expect(mark.className).toContain('bg-accent');
    fireEvent.click(mark);
    expect(onMarkPaid).toHaveBeenCalledTimes(1);
  });

  it('paid by the client: says so, with Undo; a gig whose quote was accepted keeps its balance', () => {
    const onUndo = vi.fn();
    const page = render(<FeePayoutsContent {...base} isAdmin client={{ paid: true, onUndo }} members={[member({})]} onSetPaid={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Mark as sent: Marta C.' })).toBeEnabled();
    const onBalance = vi.fn();
    page.rerender(<FeePayoutsContent {...base} isAdmin client={{ paid: true, onBalance }} members={[member({})]} onSetPaid={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'BALANCE · PAID' }));
    expect(onBalance).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('a fee never entered: said in words, no profit or loss, and the way to set it', () => {
    const onEditFee = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin feeValue="No fee set" feeState="none" bandFund={-250} onEditFee={onEditFee} members={[member({})]} onSetPaid={() => {}} />);
    expect(screen.queryByText(/Band fund/)).toBeNull();
    expect(screen.getByTestId('payouts-total').textContent).toContain('$250.00');
    fireEvent.click(screen.getByRole('button', { name: 'Set the fee' }));
    expect(onEditFee).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Edit fee' })).toBeNull();
  });

  it('a member is never told about the client', () => {
    render(<FeePayoutsContent {...base} isAdmin={false} client={{ paid: false, onMarkPaid: vi.fn() }} members={[]} ownPayout={member({})} />);
    expect(screen.queryByTestId('client-payment')).toBeNull();
  });

  it('a gig still ahead: the shares are locked and nobody can be paid', () => {
    const onSetPaid = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin locked gigAhead members={[member({}), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR' })]} onSetPaid={onSetPaid} />);
    expect(screen.getByTestId('shares-locked').textContent).toMatch(/unlock when the client has paid in full/);
    expect(screen.queryByRole('button', { name: /Mark as sent/ })).toBeNull();
    expect(onSetPaid).not.toHaveBeenCalled();
  });

  it('every share sent: "All sent", never "Shares locked", also while the client still owes', () => {
    const page = render(<FeePayoutsContent {...base} isAdmin locked members={[member({ ...sent }), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent })]} onSetPaid={() => {}} />);
    expect(screen.getByTestId('shares-all-sent')).toHaveTextContent('ALL SENT');
    expect(screen.queryByTestId('shares-locked')).toBeNull();
    page.unmount();
    render(<FeePayoutsContent {...base} isAdmin locked gigAhead members={[member({ ...sent }), member({ userId: 'u2', name: 'Jonah R.', initials: 'JR' })]} onSetPaid={() => {}} />);
    expect(screen.queryByTestId('shares-all-sent')).toBeNull();
    expect(screen.getByTestId('shares-locked')).toBeTruthy();
  });

  it('a payout already sent stays correctable while the gig is locked (D-6: from Payout details)', () => {
    const onEditPayout = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin locked members={[member({ ...sent })]} onSetPaid={() => {}} onEditPayout={onEditPayout} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the payout of Marta C.' }));
    expect(onEditPayout).toHaveBeenCalledWith('u1');
  });

  it('sent and not confirmed reads "Sent" and says it waits; confirmed reads "Received"', () => {
    render(
      <FeePayoutsContent {...base} isAdmin members={[
        member({ ...sent }),
        member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent, paidMethod: 'venmo', receivedAt: '2026-11-29T15:00:00Z' }),
        member({ userId: 'u3', name: 'Dana K.', initials: 'DK' }),
      ]} onSetPaid={() => {}} />,
    );
    expect(screen.getByText('Sent · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getAllByText('Not received yet')).toHaveLength(1);
    expect(screen.getByText('Received · Venmo · Nov 28')).toBeTruthy();
    // Paid = confirmed: one of three; sent is counted apart (D-5).
    expect(screen.getByText('MUSICIANS · 1 SENT · 1 RECEIVED OF 3')).toBeTruthy();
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
    expect(screen.getByText('Received · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Received: Jonah R.' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as sent: Jonah R.' })).toBeNull();
  });
});

/**
 * Owner, 12-06: a payout sent and never confirmed can be closed by an admin
 * after 30 days. The record says an admin closed it, not the musician.
 */
describe('Fee & payouts: an admin closes a payout nobody confirmed', () => {
  // Sent Nov 28. Dec 27: 29 days. Dec 28, 8 pm UTC: 30 days.
  const day29 = new Date('2026-12-27T20:00:00Z');
  const day30 = new Date('2026-12-28T20:00:00Z');
  const jonah = member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', ...sent, paidAt: '2026-12-20T20:00:00Z', paidOn: '2026-12-20' });

  it('before 30 days there is nothing to close', () => {
    render(<FeePayoutsContent {...base} isAdmin now={day29} members={[member({ ...sent })]} onSetPaid={() => {}} onCloseUnconfirmed={() => {}} />);
    expect(screen.getByText('Not received yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Close the payout/ })).toBeNull();
  });

  // Gig evening 2.0: under "All sent" it read "0 sent · 1 confirmed of 1".
  it('every share confirmed: nothing waits, so no "0 sent" beside "All sent"', () => {
    render(<FeePayoutsContent {...base} isAdmin members={[member({ ...sent, receivedAt: '2026-11-29T15:00:00Z' })]} onSetPaid={() => {}} />);
    expect(screen.getByTestId('shares-all-sent')).toBeTruthy();
    expect(screen.getByText('MUSICIANS · 1 RECEIVED OF 1')).toBeTruthy();
    expect(screen.queryByText(/0 SENT/)).toBeNull();
  });

  // 254 + hub rule 12-15: the musician said it hasn't arrived: the admin sees it, and gets no Close.
  it('a musician who said it hasn’t arrived: the admin sees it and cannot close the payout', () => {
    render(
      <FeePayoutsContent {...base} isAdmin now={day30} members={[member({ ...sent })]} onSetPaid={() => {}} onCloseUnconfirmed={() => {}}
        flags={{ u1: { flaggedAt: '2026-12-02T15:00:00Z', flagNote: 'Nothing on Zelle yet' } }} />,
    );
    expect(screen.getByTestId('payout-flag').textContent).toMatch(/^Says it hasn’t arrived · Dec 2 · Nothing on Zelle yet$/);
    expect(screen.queryByRole('button', { name: /Close the payout/ })).toBeNull();
    expect(screen.queryByText('No “Received” in 30 days')).toBeNull();
  });

  it('after 30 days the admin can close it: that musician only', () => {
    const onClose = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin now={day30} members={[member({ ...sent }), jonah]} onSetPaid={() => {}} onCloseUnconfirmed={onClose} />);
    expect(screen.getByText('No “Received” in 30 days')).toBeTruthy();
    expect(screen.getAllByText('Not received yet')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Close the payout of Jonah R.' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close the payout of Marta C.' }));
    expect(onClose).toHaveBeenCalledWith('u1');
    // Still open until the admin does: one of two is not "paid".
    expect(screen.getByText('MUSICIANS · 2 SENT · 0 RECEIVED OF 2')).toBeTruthy();
  });

  it('their own share is never closed that way: they tap "Received"', () => {
    render(
      <FeePayoutsContent {...base} isAdmin now={day30} viewerId="u1" members={[member({ ...sent })]} onSetPaid={() => {}} onConfirmReceived={() => {}} onCloseUnconfirmed={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Received' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Close the payout/ })).toBeNull();
  });

  it('closed by an admin: never “Received”, and it says who closed it', () => {
    render(
      <FeePayoutsContent {...base} isAdmin now={day30} members={[member({ ...sent, receivedAt: '2026-12-28T21:00:00Z', closedByAdmin: true }), jonah]}
        onSetPaid={() => {}} onCloseUnconfirmed={() => {}} />,
    );
    expect(screen.getByText('Closed · Zelle · Nov 28')).toBeTruthy();
    // Who closed it is the record: on a narrow screen it wraps, it is never cut with "…".
    expect(screen.getByText('Closed by an admin, without “Received”').className).not.toMatch(/\btruncate\b/);
    expect(screen.getByText(/· 0 RECEIVED OF 2$/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Close the payout/ })).toBeNull();
  });

  it('a member has no "Close", and reads that the band closed their payout', () => {
    const mine = member({ userId: 'me', name: 'Me', ...sent, receivedAt: '2026-12-28T21:00:00Z', closedByAdmin: true });
    render(<FeePayoutsContent {...base} isAdmin={false} now={day30} feeLabel="Your assigned fee" feeValue="$250" members={[mine]} ownPayout={mine} onConfirmReceived={() => {}} />);
    expect(screen.getByText('Closed · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByText('Closed by an admin, without “Received”')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Received' })).toBeNull();
    cleanup();
    const open = member({ userId: 'me', name: 'Me', ...sent });
    render(<FeePayoutsContent {...base} isAdmin={false} now={day30} feeLabel="Your assigned fee" feeValue="$250" members={[open]} ownPayout={open} onConfirmReceived={() => {}} onCloseUnconfirmed={() => {}} />);
    expect(screen.queryByRole('button', { name: /Close the payout/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Received' })).toBeTruthy();
  });

  it('a statement says it too, on that gig only', () => {
    const rowOf = (over: object) => ({ eventId: 'a', title: 'Rooftop wedding', date: '2026-11-28', venue: null, fee: 250, paidAt: '2026-11-28T20:00:00Z', method: 'zelle' as const, paidOn: '2026-11-28', note: null, ...over });
    render(
      <StatementGigList today="2026-12-30" formatMoney={money} rows={[
        rowOf({ receivedAt: '2026-12-28T21:00:00Z', closedByAdmin: true }),
        rowOf({ eventId: 'b', title: 'Loft party', receivedAt: '2026-11-29T15:00:00Z' }),
      ]} />,
    );
    expect(screen.getAllByText('Closed by an admin, without “Received”')).toHaveLength(1);
    expect(within(screen.getByText('Rooftop wedding').closest('li') as HTMLElement).getByText('Closed by an admin, without “Received”')).toBeTruthy();
    expect(screen.getByText('Closed by an admin, without “Received”').className).not.toMatch(/\btruncate\b/);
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
    expect(screen.queryByText('RECEIVED')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Received' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('confirmed: paid, nothing left to tap', () => {
    render(own({ ...sent, receivedAt: '2026-11-29T15:00:00Z' }));
    expect(screen.getByText('Received · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByText('RECEIVED')).toBeTruthy();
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
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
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

describe('the client of a cancelled gig', () => {
  const row = (kept: number | null) => {
    cleanup();
    render(<FeePayoutsContent {...base} isAdmin members={[]} client={{ paid: true, online: true, onMark: vi.fn(), kept } as never} />);
    return screen.getByTestId('client-payment');
  };
  it('says what was kept, and is not green when that is nothing', () => {
    expect(row(0)).toHaveTextContent('You kept nothing.');
    expect(row(0).querySelector('[data-status="yes"]')).toBeNull();
    expect(row(200)).toHaveTextContent('You kept $200.00.');
    expect(row(200).querySelector('[data-status="yes"]')).not.toBeNull();
    expect(row(null)).toHaveTextContent('Paid');
  });
});
