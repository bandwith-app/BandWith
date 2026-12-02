/**
 * Plan F4: "My money" for the signed-in member: their own gigs with their
 * own fee, paid or due (method and date), the year total, and their own
 * statement PDF. Nothing that is not theirs is ever asked for.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const getMemberStatement = vi.fn();
const buildStatementPdfReady = vi.fn(async (_input: Record<string, unknown>) => new Blob(['%PDF'], { type: 'application/pdf' }));
const shareFile = vi.fn(async (_blob: Blob, _name: string) => 'downloaded');
const rpc = vi.fn();
const from = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (...a: unknown[]) => from(...a) } }));
vi.mock('@/lib/services/payouts', () => ({ getMemberStatement: (...a: unknown[]) => getMemberStatement(...a) }));
vi.mock('@/lib/services/statementPdf', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/statementPdf')>()),
  buildStatementPdfReady: (input: Record<string, unknown>) => buildStatementPdfReady(input),
}));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: (blob: Blob, name: string) => shareFile(blob, name) }));

import { MyMoneySheet } from '../MyMoneySheet';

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
  buildStatementPdfReady.mockClear();
  shareFile.mockClear();
  rpc.mockClear();
  from.mockClear();
});

describe('My money', () => {
  it('this year: the year total, paid, due and what is coming up', async () => {
    render(<MyMoneySheet {...props} />);
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalledWith('b1', 'me', '2026-01-01', '2026-12-31'));
    await screen.findByText('Summer Fest Opening');
    // Year total = what the gigs played are worth: paid + due.
    expect(within(screen.getByTestId('my-money-total')).getByLabelText('$500.50')).toBeTruthy();
    expect(screen.getByTestId('my-money-paid').textContent).toContain('$250.00');
    expect(screen.getByTestId('my-money-due').textContent).toContain('$250.50');
    expect(screen.getByTestId('my-money-upcoming').textContent).toContain('$250.00');
  });

  it('each gig: own fee, paid with method and date, due, or coming up', async () => {
    render(<MyMoneySheet {...props} />);
    const list = within(await screen.findByRole('list', { name: 'Gigs' }));
    const items = list.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain('Private party in Montauk');
    expect(items[0].textContent).toContain('Paid · Zelle · Nov 14');
    expect(items[0].textContent).toContain('Sent after the gig');
    expect(items[0].textContent).toContain('$250.00');
    expect(items[1].textContent).toContain('Due');
    expect(items[2].textContent).toContain('Coming up');
  });

  it('last year', async () => {
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    await waitFor(() => expect(getMemberStatement).toHaveBeenLastCalledWith('b1', 'me', '2025-01-01', '2025-12-31'));
  });

  it('downloads their own statement for the year shown', async () => {
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: 'Download statement' }));
    await waitFor(() => expect(shareFile).toHaveBeenCalled());
    expect(buildStatementPdfReady).toHaveBeenCalledWith(expect.objectContaining({ bandName: 'Velvet Static', musician: 'Marta C.', from: '2026-01-01', to: '2026-12-31', rows, today: '2026-12-01' }));
    expect(shareFile.mock.calls[0][1]).toBe('Statement_Marta_C_2026.pdf');
  });

  it('privacy: asks only for the member themselves, and for nothing else', async () => {
    render(<MyMoneySheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalledTimes(2));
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
    expect((screen.getByRole('button', { name: 'Download statement' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
