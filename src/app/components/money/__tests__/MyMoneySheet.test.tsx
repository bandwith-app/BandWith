/**
 * Plan F4: "My money" for the signed-in member: their own gigs with their
 * own fee, paid or due (method and date), the year total, and their own
 * statement PDF. Nothing that is not theirs is ever asked for.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act, cleanup } from '@testing-library/react';

const getMemberStatement = vi.fn();
const buildStatementPdfReady = vi.fn(async (_input: Record<string, unknown>) => new Blob(['%PDF'], { type: 'application/pdf' }));
const shareFile = vi.fn(async (_blob: Blob, _name: string) => 'downloaded');
const rpc = vi.fn();
const from = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));
const getMyPayoutPref = vi.fn();
const setMyPayoutPref = vi.fn();
const confirmPayoutReceived = vi.fn();
const undoPayoutReceived = vi.fn();
const showAppToast = vi.fn();
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => showAppToast(...a) }));
const { undoOutcome: realUndoOutcome } = await vi.importActual<typeof import('@/lib/services/payouts')>('@/lib/services/payouts');
const getPayoutNotes = vi.fn(async (..._a: unknown[]): Promise<unknown> => ({ data: [], error: null, supported: false }));
vi.mock('@/lib/services/payouts', () => ({
  getMemberStatement: (...a: unknown[]) => getMemberStatement(...a),
  // M1 (221): the member's own preference and their own "Received".
  getMyPayoutPref: (...a: unknown[]) => getMyPayoutPref(...a),
  setMyPayoutPref: (...a: unknown[]) => setMyPayoutPref(...a),
  confirmPayoutReceived: (...a: unknown[]) => confirmPayoutReceived(...a),
  // 12-20 #176 (281): the member's undo of their own "Received".
  undoPayoutReceived: (...a: unknown[]) => undoPayoutReceived(...a),
  undoOutcome: (...a: [unknown, boolean?]) => realUndoOutcome(...a),
  // 254: who sent it and "I haven't received this" (a server before 254 has neither).
  getPayoutNotes: (...x: unknown[]) => getPayoutNotes(...x),
  flagPayout: async () => ({ flaggedAt: null, error: null }),
}));
vi.mock('@/lib/services/statementPdf', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/statementPdf')>()),
  buildStatementPdfReady: (input: Record<string, unknown>) => buildStatementPdfReady(input),
}));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: (blob: Blob, name: string) => shareFile(blob, name) }));

const laptop = vi.fn(() => false);
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => laptop() }));

import { MyMoneySheet } from '../MyMoneySheet';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { setActiveCurrency } from '@/lib/currency';

const money = (n: number) => `$${n.toFixed(2)}`;
const rows = [
  { eventId: 'a', title: 'Private party in Montauk', date: '2026-11-12', venue: 'Dune House', fee: 250, paidAt: 'T', method: 'zelle', paidOn: '2026-11-14', note: 'Sent after the gig' },
  { eventId: 'b', title: 'Summer Fest Opening', date: '2026-11-25', venue: 'Riverside Bandshell', fee: 250.5, paidAt: null, method: null, paidOn: null, note: null },
  { eventId: 'c', title: 'Hudson Valley Wedding', date: '2026-12-06', venue: 'Glenwood Manor', fee: 250, paidAt: null, method: null, paidOn: null, note: null },
];
const props = { open: true, onClose: () => {}, bandId: 'b1', bandName: 'Velvet Static', userId: 'me', name: 'Marta C.', today: '2026-12-01', formatMoney: money };

beforeEach(() => {
  getMemberStatement.mockReset();
  getMemberStatement.mockResolvedValue({ data: rows, error: null });
  getMyPayoutPref.mockReset();
  getMyPayoutPref.mockResolvedValue({ data: null, error: null, supported: true });
  setMyPayoutPref.mockReset();
  confirmPayoutReceived.mockReset();
  undoPayoutReceived.mockReset();
  showAppToast.mockReset();
  buildStatementPdfReady.mockClear();
  shareFile.mockClear();
  rpc.mockClear();
  from.mockClear();
});

// Final total audit #4: €300 and $200 are two totals, never "$500".
// Final total audit #13: in January, Confirm on a December payout opens last year.
describe('My money, not read', () => {
  it('says so in the shared box, and Try again reads it', async () => {
    getMemberStatement.mockResolvedValueOnce({ data: [], error: new Error('Failed to fetch') });
    render(<MyMoneySheet {...props} />);
    const box = await screen.findByRole('alert');
    expect(box.hasAttribute('data-bw-load-failed')).toBe(true);
    fireEvent.click(within(box).getByRole('button', { name: 'Try again' }));
    expect((await screen.findAllByText('Summer Fest Opening')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
  });
});

describe('My money opened on a gig', () => {
  it('opens on the year of the gig it was opened for', async () => {
    render(<MyMoneySheet {...props} today="2027-01-05" focusEventId="a" focusDate="2026-12-20" />);
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: '2026' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('a gig of this year, or none: this year', async () => {
    render(<MyMoneySheet {...props} today="2027-01-05" />);
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: '2027' }).getAttribute('aria-pressed')).toBe('true');
  });
});

// Run 10: a row's button lay on the hinge, where it can't be tapped.
describe('My money on the Duo as a laptop', () => {
  afterEach(() => { laptop.mockReturnValue(false); });
  it('the title and the sum share the part held over the fold; the rows scroll under it', async () => {
    laptop.mockReturnValue(true);
    render(<MyMoneySheet {...props} />);
    const total = await screen.findByTestId('my-money-total');
    const form = total.closest('.bw-fold-form.overflow-y-auto')!;
    const held = form.firstElementChild!;
    expect(held.contains(total)).toBe(true);
    expect(within(held as HTMLElement).getByRole('heading', { name: 'My money' })).toBeTruthy();
    expect(held.contains(screen.getAllByText('Summer Fest Opening')[0])).toBe(false);
    expect(form.contains(screen.getAllByText('Summer Fest Opening')[0])).toBe(true);
  });
});

describe('My money in two currencies', () => {
  const mixed = [
    { eventId: 'e', title: 'Lisbon Jazz Night', date: '2026-10-02', venue: null, fee: 300, paidAt: null, method: null, paidOn: null, note: null, currency: 'EUR' },
    { eventId: 'u', title: 'Brooklyn Bowl', date: '2026-10-09', venue: null, fee: 200, paidAt: null, method: null, paidOn: null, note: null, currency: 'USD' },
  ];

  it('the totals and each gig keep € and $ apart', async () => {
    getMemberStatement.mockResolvedValue({ data: mixed, error: null });
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Lisbon Jazz Night');
    const total = screen.getByTestId('my-money-total');
    expect(within(total).getByLabelText('€300')).toBeTruthy();
    expect(within(total).getByTestId('my-money-total-other').textContent).toBe('$200');
    expect(within(total).queryByLabelText(/500/)).toBeNull();
    const played = screen.getByTestId('my-money-played').textContent || '';
    expect(played).toContain('€300');
    expect(played).toContain('$200');
    const items = within(screen.getByRole('list', { name: 'Gigs' })).getAllByRole('listitem');
    expect(items[0].textContent).toContain('€300');
    expect(items[1].textContent).toContain('$200');
  });
});

// F2, F7 (the walk, Dec 27): on January 10 "Owed to you" said this year's $300 and forgot December's $600;
// in December the page said "Coming up $300" under a tile of $900.
describe('My money over New Year', () => {
  const gigs = [
    { eventId: 'x', title: 'Old debt', date: '2024-05-04', venue: null, fee: 100, paidAt: null, method: null, paidOn: null, note: null },
    { eventId: 'y', title: 'Uptown Fest', date: '2026-12-22', venue: null, fee: 300, paidAt: null, method: null, paidOn: null, note: null },
    { eventId: 'w', title: 'Loft party', date: '2026-12-10', venue: null, fee: 150, paidAt: 'T', receivedAt: null, method: 'zelle', paidOn: '2026-12-11', note: null },
    { eventId: 'z', title: 'Hudson Valley Wedding', date: '2027-01-02', venue: null, fee: 300, paidAt: null, method: null, paidOn: null, note: null },
    { eventId: 'q', title: 'Summer wedding', date: '2027-06-12', venue: null, fee: 600, paidAt: null, method: null, paidOn: null, note: null },
  ];
  const amount = () => screen.getByTestId('my-money-total').querySelector('[aria-label]')!.getAttribute('aria-label');
  const coming = () => screen.getByTestId('my-money-upcoming').textContent;
  it.each([
    ['2026-12-31', '$400.00', '$900.00'],
    ['2027-01-01', '$400.00', '$900.00'],
    ['2027-01-10', '$700.00', '$600.00'],
  ])('on %s everything owed and everything coming, whatever year is chosen', async (today, due, ahead) => {
    getMemberStatement.mockResolvedValue({ data: gigs, error: null });
    render(<MyMoneySheet {...props} today={today} />);
    await screen.findByText('Uptown Fest');
    for (const year of ['2026', '2027', '2024']) {
      fireEvent.click(screen.getByRole('button', { name: year }));
      expect(amount()).toBe(due);
      expect(coming()).toContain(ahead);
      expect(screen.getByTestId('my-money-sent').textContent).toContain('$150.00');
      expect(screen.getByText('Uptown Fest')).toBeTruthy();
    }
  });
});

describe('My money', () => {
  it('this year: the year total, paid, due and what is coming up', async () => {
    render(<MyMoneySheet {...props} />);
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalledWith('b1', 'me', '1900-01-01', '2999-12-31'));
    await screen.findByText('Summer Fest Opening');
    // 2.0: what is still owed, first and big; then what the gigs played are worth (paid + due).
    expect(screen.getByTestId('my-money-total').textContent).toContain('Owed to you');
    expect(within(screen.getByTestId('my-money-total')).getByLabelText('$250.50')).toBeTruthy();
    expect(screen.getByTestId('my-money-played').textContent).toContain('$500.50');
    expect(screen.getByTestId('my-money-paid').textContent).toContain('$250.00');
    expect(screen.getByTestId('my-money-upcoming').textContent).toContain('$250.00');
  });

  it('each gig: own fee, paid with method and date, due, or coming up', async () => {
    render(<MyMoneySheet {...props} />);
    const items = [
      ...within(await screen.findByRole('list', { name: 'Gigs' })).getAllByRole('listitem'),
      ...within(screen.getByRole('list', { name: 'Received' })).getAllByRole('listitem'),
    ];
    expect(items).toHaveLength(3);
    // 2.0: still owed first, then coming up; what is paid is in the year's history.
    expect(items[0].textContent).toContain('Owed'); // D-7: one word for played, not sent yet
    expect(items[1].textContent).toContain('Coming up');
    expect(items[2].textContent).toContain('Private party in Montauk');
    expect(items[2].textContent).toContain('Received · Zelle · Nov 14');
    expect(items[2].textContent).toContain('Sent after the gig');
    expect(items[2].textContent).toContain('$250.00');
  });

  it('last year', async () => {
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    expect(await screen.findByText('No gigs in this period.')).toBeTruthy();
    // The year is the history's: what is open stays (F2).
    expect(screen.getByText('Summer Fest Opening')).toBeTruthy();
    expect(within(screen.getByTestId('my-money-total')).getByLabelText('$250.50')).toBeTruthy();
  });

  it('downloads their own statement for the year shown', async () => {
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF · 2026: Download statement' }));
    await waitFor(() => expect(shareFile).toHaveBeenCalled());
    expect(buildStatementPdfReady).toHaveBeenCalledWith(expect.objectContaining({ bandName: 'Velvet Static', musician: 'Marta C.', from: '2026-01-01', to: '2026-12-31', rows, today: '2026-12-01' }));
    expect(shareFile.mock.calls[0][1]).toBe('Statement_Marta_C_2026.pdf');
  });

  it('privacy: asks only for the member themselves, and for nothing else', async () => {
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    for (const call of getMemberStatement.mock.calls) expect(call.slice(0, 2)).toEqual(['b1', 'me']);
    // No gig fee, band fund, expenses or lineup: no other request at all.
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    expect(screen.queryByText(/band fund|band fee|expenses/i)).toBeNull();
    // One musician: no picker to look at someone else.
    expect(screen.queryByRole('group', { name: 'Musician' })).toBeNull();
  });

  it('nothing yet says so; a failure says so and offers no download', async () => {
    getMemberStatement.mockResolvedValueOnce({ data: [], error: null });
    const first = render(<MyMoneySheet {...props} />);
    expect(await screen.findByText('No gigs in this period.')).toBeTruthy();
    first.unmount();
    getMemberStatement.mockResolvedValueOnce({ data: [], error: new Error('offline') });
    render(<MyMoneySheet {...props} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Download PDF · 2026: Download statement' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

/**
 * M1 (221): money the admin marked is "Sent" until the member confirms it
 * here, and the member says once how they want to be paid.
 */
describe('My money: "Received" and how I get paid', () => {
  const sentRows = [
    { eventId: 'a', title: 'Private party in Montauk', date: '2026-11-12', venue: 'Dune House', fee: 250, paidAt: 'T', method: 'zelle', paidOn: '2026-11-14', note: null, receivedAt: '2026-11-15T10:00:00Z' },
    { eventId: 'b', title: 'Summer Fest Opening', date: '2026-11-25', venue: 'Riverside Bandshell', fee: 300, paidAt: 'T', method: 'venmo', paidOn: '2026-11-27', note: null, receivedAt: null },
  ];

  it('what an admin closed is not "Received": a quiet line says so, and it is not owed', async () => {
    getMemberStatement.mockResolvedValue({ data: [sentRows[0], { ...sentRows[1], receivedAt: '2026-12-28T10:00:00Z', closedByAdmin: true }], error: null });
    render(<MyMoneySheet {...props} />);
    await screen.findByRole('list', { name: 'Received' });
    expect(screen.getByTestId('my-money-paid').textContent).toContain('$250.00');
    expect(screen.getByTestId('my-money-closed').textContent).toBe('$300.00 closed by the admin');
    expect(screen.getByTestId('my-money-played').textContent).toContain('$550.00');
    expect(within(screen.getByTestId('my-money-total')).getByLabelText('$0.00')).toBeTruthy();
    expect(screen.queryByTestId('my-money-sent')).toBeNull();
  });

  it('a payout sent and not confirmed is not "paid" yet; "Received" closes it', async () => {
    getMemberStatement.mockResolvedValue({ data: sentRows, error: null });
    confirmPayoutReceived.mockResolvedValue({ data: { event_id: 'b', user_id: 'me', received_at: '2026-12-01T12:00:00Z', by_member: true }, error: null });
    render(<MyMoneySheet {...props} />);
    const list = within(await screen.findByRole('list', { name: 'Gigs' }));
    expect(screen.getByTestId('my-money-paid').textContent).toContain('$250.00');
    expect(screen.getByTestId('my-money-sent').textContent).toContain('$300.00');
    // The gig was played: its money counts in the year, confirmed or not.
    expect(screen.getByTestId('my-money-played').textContent).toContain('$550.00');
    expect(within(screen.getByTestId('my-money-total')).getByLabelText('$0.00')).toBeTruthy();
    const open = list.getAllByRole('listitem')[0]; // the one to confirm leads
    expect(open.textContent).toContain('Sent · Venmo · Nov 27');
    fireEvent.click(within(open).getByRole('button', { name: 'Received: Summer Fest Opening' }));
    await waitFor(() => expect(confirmPayoutReceived).toHaveBeenCalledWith('b'));
    await waitFor(() => expect(screen.getByTestId('my-money-paid').textContent).toContain('$550.00'));
    expect(screen.queryByTestId('my-money-sent')).toBeNull();
    expect(within(screen.getByRole('list', { name: 'Received' })).getAllByRole('listitem')[0].textContent).toContain('Received · Venmo · Nov 27');
  });

  // 12-20 #176: a "Received" tapped by mistake is undone from the toast.
  it('"Received" says so with an Undo, and Undo puts the payout back to sent', async () => {
    getMemberStatement.mockResolvedValue({ data: sentRows, error: null });
    confirmPayoutReceived.mockResolvedValue({ data: { event_id: 'b', user_id: 'me', received_at: '2026-12-01T12:00:00Z', by_member: true }, error: null });
    undoPayoutReceived.mockResolvedValue({ error: null });
    render(<MyMoneySheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Received: Summer Fest Opening' }));
    await waitFor(() => expect(showAppToast).toHaveBeenCalled());
    const [message, type, action] = showAppToast.mock.calls[0] as [string, string, { label: string; onClick: () => Promise<void> }];
    expect(message).toBe('Marked as received');
    expect(type).toBe('success');
    expect(action.label).toBe('Undo');
    await waitFor(() => expect(screen.queryByTestId('my-money-sent')).toBeNull());
    await act(async () => {
      await action.onClick();
    });
    expect(undoPayoutReceived).toHaveBeenCalledWith('b');
    await waitFor(() => expect(screen.getByTestId('my-money-sent').textContent).toContain('$300.00'));
    expect(screen.getByRole('button', { name: 'Received: Summer Fest Opening' })).toBeTruthy();
  });

  it('an Undo the server refuses leaves it received and says so', async () => {
    getMemberStatement.mockResolvedValue({ data: sentRows, error: null });
    confirmPayoutReceived.mockResolvedValue({ data: { event_id: 'b', user_id: 'me', received_at: '2026-12-01T12:00:00Z', by_member: true }, error: null });
    undoPayoutReceived.mockResolvedValue({ error: Object.assign(new Error('late'), { code: 'BW224' }) });
    render(<MyMoneySheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Received: Summer Fest Opening' }));
    await waitFor(() => expect(showAppToast).toHaveBeenCalled());
    const action = showAppToast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await action.onClick();
    });
    expect(showAppToast).toHaveBeenLastCalledWith('Couldn’t undo. Ask an admin of the band to fix it.', 'error');
    expect(screen.queryByTestId('my-money-sent')).toBeNull();
  });

  it('review 12-21: an Undo that does not reach the server offers Try again, which undoes it', async () => {
    getMemberStatement.mockResolvedValue({ data: sentRows, error: null });
    confirmPayoutReceived.mockResolvedValue({ data: { event_id: 'b', user_id: 'me', received_at: '2026-12-01T12:00:00Z', by_member: true }, error: null });
    undoPayoutReceived.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValueOnce({ error: null });
    render(<MyMoneySheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Received: Summer Fest Opening' }));
    await waitFor(() => expect(showAppToast).toHaveBeenCalled());
    const undo = showAppToast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await undo.onClick();
    });
    const [message, type, retry] = showAppToast.mock.calls[showAppToast.mock.calls.length - 1] as [string, string, { label: string; onClick: () => Promise<void> }];
    expect([message, type, retry?.label]).toEqual(['Couldn’t undo. Try again.', 'error', 'Try again']);
    await act(async () => {
      await retry.onClick();
    });
    expect(undoPayoutReceived).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.getByTestId('my-money-sent').textContent).toContain('$300.00'));
  });

  it('a "Received" that does not reach the server leaves it open and says so', async () => {
    getMemberStatement.mockResolvedValue({ data: sentRows, error: null });
    confirmPayoutReceived.mockResolvedValue({ data: null, error: new Error('offline') });
    render(<MyMoneySheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Received: Summer Fest Opening' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('my-money-sent').textContent).toContain('$300.00');
  });

  it('how I get paid: not set, then saved once with the handle cleaned', async () => {
    setMyPayoutPref.mockResolvedValue({ data: { method: 'venmo', handle: 'marta-c' }, error: null });
    // A New York band: dollars, so Zelle and Venmo are in the short list (UX audit 12-15 D-8).
    setActiveCurrency('USD');
    render(<MyMoneySheet {...props} />);
    const row = await screen.findByTestId('my-payout-pref');
    expect(getMyPayoutPref).toHaveBeenCalledWith('me');
    expect(row.textContent).toContain('Not set');
    fireEvent.click(within(row).getByRole('button', { name: 'Add' }));
    const methods = within(await screen.findByRole('group', { name: 'Preferred method' }));
    // No method for a single country is left out, none is Russia-only: the rest sit behind More methods (D-8).
    fireEvent.click(methods.getByRole('button', { name: 'More methods' }));
    for (const m of ['Zelle', 'Venmo', 'Cash App', 'PayPal', 'Interac', 'Bank transfer', 'Bizum', 'Satispay', 'Revolut', 'Wise', 'PayID', 'UPI', 'Cash', 'Check', 'Other']) {
      expect(methods.getByRole('button', { name: m })).toBeTruthy();
    }
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(methods.getByRole('button', { name: 'Venmo' }));
    fireEvent.change(screen.getByLabelText('Your Venmo username'), { target: { value: ' https://venmo.com/u/marta-c ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(setMyPayoutPref).toHaveBeenCalledWith({ method: 'venmo', handle: 'marta-c' }));
    await waitFor(() => expect(screen.getByTestId('my-payout-pref').textContent).toContain('Venmo · marta-c'));
  });

  it('cash needs no handle; a saved preference can be removed', async () => {
    getMyPayoutPref.mockResolvedValue({ data: { method: 'zelle', handle: 'marta@example.com' }, error: null, supported: true });
    setMyPayoutPref.mockResolvedValue({ data: null, error: null });
    render(<MyMoneySheet {...props} />);
    const row = await screen.findByTestId('my-payout-pref');
    await waitFor(() => expect(row.textContent).toContain('Zelle · marta@example.com'));
    fireEvent.click(within(row).getByRole('button', { name: 'Change' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cash' }));
    expect(screen.queryByLabelText('Email or phone number')).toBeNull();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Remove my preference' }));
    await waitFor(() => expect(setMyPayoutPref).toHaveBeenCalledWith(null));
    await waitFor(() => expect(screen.getByTestId('my-payout-pref').textContent).toContain('Not set'));
  });

  it('a database before 221 shows no preference row', async () => {
    getMyPayoutPref.mockResolvedValue({ data: null, error: null, supported: false });
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    expect(screen.queryByTestId('my-payout-pref')).toBeNull();
  });
});

describe('My money offline (audit 12-15 C-15)', () => {
  const rows = [
    { eventId: 'b', title: 'Summer Fest Opening', date: '2026-11-25', venue: 'Riverside Bandshell', fee: 300, paidAt: 'T', method: 'venmo', paidOn: '2026-11-27', note: null, receivedAt: null },
  ];
  afterEach(() => reportNetworkStatus(true));

  it('"Received" says it needs internet before the tap, and nothing is sent', async () => {
    getMemberStatement.mockResolvedValue({ data: rows, error: null });
    render(<MyMoneySheet {...props} />);
    await screen.findByRole('button', { name: 'Received: Summer Fest Opening' });
    act(() => reportNetworkStatus(false));
    expect(screen.getByTestId('my-money-offline').textContent).toBe('Needs internet: you’re offline. Received works again when you’re back online.');
    fireEvent.click(screen.getByRole('button', { name: 'Received: Summer Fest Opening' }));
    expect(confirmPayoutReceived).not.toHaveBeenCalled();
  });

  it('how I get paid: Save and Remove are off offline, and the sheet says why', async () => {
    getMyPayoutPref.mockResolvedValue({ data: { method: 'zelle', handle: 'marta@example.com' }, error: null, supported: true });
    render(<MyMoneySheet {...props} />);
    const row = await screen.findByTestId('my-payout-pref');
    await waitFor(() => expect(row.textContent).toContain('Zelle'));
    fireEvent.click(within(row).getByRole('button', { name: 'Change' }));
    await screen.findByRole('button', { name: 'Remove my preference' });
    act(() => reportNetworkStatus(false));
    expect(screen.getByTestId('payout-pref-offline').textContent).toBe('Needs internet: you’re offline.');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Remove my preference' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => reportNetworkStatus(true));
    expect(screen.queryByTestId('payout-pref-offline')).toBeNull();
  });
});

// Owner's rules, Dec 25: the amount, two "Received" and the statement were all lime.
describe('My money: one lime button', () => {
  const sent = (eventId: string, title: string) => ({ eventId, title, date: '2026-10-02', venue: null, fee: 300, paidAt: '2026-10-05T10:00:00Z', receivedAt: null, method: 'zelle', paidOn: '2026-10-05', note: null, currency: 'USD' });
  const lime = () => screen.getAllByRole('button').filter((b) => b.className.split(' ').includes('bg-accent')).map((b) => b.textContent);
  it('the first payout to confirm; the statement when nothing waits', async () => {
    getMemberStatement.mockResolvedValue({ data: [sent('a', 'Pier 17 Loft'), sent('b', 'Blue Lantern')], error: null });
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Blue Lantern');
    expect(lime()).toEqual(['Received']);
    expect(screen.getByTestId('my-money-total').className).not.toContain('bg-accent');
    cleanup();
    getMemberStatement.mockResolvedValue({ data: [{ ...sent('a', 'Pier 17 Loft'), receivedAt: '2026-10-06T10:00:00Z' }], error: null });
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Pier 17 Loft');
    expect(lime()).toEqual(['Download PDF · 2026']);
  });

  it('still owed, nothing to confirm: the reminder to the admins, until it is sent', async () => {
    getPayoutNotes.mockResolvedValueOnce({ data: [], error: null, supported: true });
    getMemberStatement.mockResolvedValue({ data: [{ ...sent('a', 'Pier 17 Loft'), paidAt: null, method: null, paidOn: null }], error: null });
    render(<MyMoneySheet {...props} />);
    await screen.findByRole('button', { name: 'Remind the admins: Pier 17 Loft' });
    expect(lime()).toEqual(['Remind the admins']);
  });
});

// The app hands the list in again on every render of its own (walk H, 353: joined with the bands left).
describe('My money, the same bands handed in again', () => {
  const list = () => [{ id: 'b1', name: 'Velvet Static', currency: null }, { id: 'b2', name: 'The Late Shift', currency: null }];
  it('reads nothing again and keeps what is on screen', async () => {
    const { rerender } = render(<MyMoneySheet {...props} bands={list()} />);
    await screen.findByText('Summer Fest Opening');
    const reads = getMemberStatement.mock.calls.length;
    rerender(<MyMoneySheet {...props} bands={list()} />);
    expect(screen.getByText('Summer Fest Opening')).toBeTruthy();
    expect(getMemberStatement.mock.calls.length).toBe(reads);
  });
});
