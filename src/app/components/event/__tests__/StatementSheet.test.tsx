/**
 * Plan F3: an admin makes the statement PDF of any musician of the gig for
 * this year, last year or a custom range.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const getMemberStatement = vi.fn();
const buildStatementPdfReady = vi.fn(async (_input: Record<string, unknown>) => new Blob(['%PDF'], { type: 'application/pdf' }));
const shareFile = vi.fn(async (_blob: Blob, _name: string) => 'downloaded');
vi.mock('@/lib/services/payouts', () => ({ getMemberStatement: (...a: unknown[]) => getMemberStatement(...a) }));
vi.mock('@/lib/services/statementPdf', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/statementPdf')>()),
  buildStatementPdfReady: (input: Record<string, unknown>) => buildStatementPdfReady(input),
}));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: (blob: Blob, name: string) => shareFile(blob, name) }));

import { Capacitor } from '@capacitor/core';
import { StatementSheet } from '../StatementSheet';

const money = (n: number) => `$${n.toFixed(2)}`;
const rows = [
  { eventId: 'a', title: 'Summer Fest Opening', date: '2026-07-04', venue: 'Riverside Bandshell', fee: 200, paidAt: 'T', method: 'zelle', paidOn: '2026-07-06', note: null },
  { eventId: 'b', title: 'Private party', date: '2026-11-12', venue: null, fee: 250, paidAt: null, method: null, paidOn: null, note: null },
];
const props = {
  open: true, onClose: () => {}, bandId: 'b1', bandName: 'The Night Owls', today: '2026-12-01', formatMoney: money,
  musicians: [{ userId: 'u1', name: 'Marta C.' }, { userId: 'u2', name: 'Jonah R.' }],
};

beforeEach(() => {
  getMemberStatement.mockReset();
  getMemberStatement.mockResolvedValue({ data: rows, error: null });
  buildStatementPdfReady.mockClear();
  shareFile.mockClear();
});

describe('musician statements', () => {
  it('this year for the first musician: gigs, paid and due', async () => {
    render(<StatementSheet {...props} />);
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalledWith('b1', 'u1', '2026-01-01', '2026-12-31'));
    expect(await screen.findByText('Summer Fest Opening')).toBeTruthy();
    expect(screen.getByTestId('statement-paid').textContent).toContain('$200.00');
    expect(screen.getByTestId('statement-due').textContent).toContain('$250.00');
  });

  it('what an admin closed is not in “Received”: it has its own quiet line', async () => {
    getMemberStatement.mockResolvedValue({ data: [{ ...rows[0], receivedAt: '2026-08-10T10:00:00Z', closedByAdmin: true }, rows[1]], error: null });
    render(<StatementSheet {...props} />);
    expect((await screen.findByTestId('statement-closed')).textContent).toBe('$200.00 closed by the admin');
    expect(screen.getByTestId('statement-paid').textContent).toContain('$0.00');
    expect(screen.getByTestId('statement-due').textContent).toContain('$250.00');
  });

  it('a gig with no fee says so, and a cancelled one that was paid says it was canceled', async () => {
    getMemberStatement.mockResolvedValue({ data: [{ ...rows[0], cancelled: true }, { ...rows[1], fee: 0 }], error: null });
    render(<StatementSheet {...props} />);
    const [paid, free] = [(await screen.findByText('Summer Fest Opening')).closest('li')!, screen.getByText('Private party').closest('li')!];
    expect(paid.textContent).toContain('The gig was canceled');
    expect(free.textContent).toContain('No fee set');
    expect(free.textContent).not.toContain('$0');
  });

  it('not read: the shared box says so, and Try again reads it', async () => {
    getMemberStatement.mockResolvedValueOnce({ data: [], error: new Error('Failed to fetch') });
    render(<StatementSheet {...props} />);
    const box = await screen.findByRole('alert');
    expect(box.hasAttribute('data-bw-load-failed')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Summer Fest Opening')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('another musician, last year', async () => {
    render(<StatementSheet {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Jonah R.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Last year' }));
    await waitFor(() => expect(getMemberStatement).toHaveBeenLastCalledWith('b1', 'u2', '2025-01-01', '2025-12-31'));
  });

  it('a custom range waits for two dates in order', async () => {
    render(<StatementSheet {...props} />);
    await waitFor(() => expect(getMemberStatement).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-02-01' } });
    expect((screen.getByRole('button', { name: 'Download PDF' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-05-31' } });
    await waitFor(() => expect(getMemberStatement).toHaveBeenLastCalledWith('b1', 'u1', '2026-03-01', '2026-05-31'));
  });

  it('downloads the PDF of what is shown', async () => {
    render(<StatementSheet {...props} />);
    await screen.findByText('Summer Fest Opening');
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(shareFile).toHaveBeenCalled());
    expect(buildStatementPdfReady).toHaveBeenCalledWith(expect.objectContaining({ bandName: 'The Night Owls', musician: 'Marta C.', from: '2026-01-01', to: '2026-12-31', rows, today: '2026-12-01' }));
    expect(shareFile.mock.calls[0][1]).toBe('Statement_Marta_C_2026.pdf');
  });

  it('native: the button says Share PDF (the share sheet opens, nothing downloads; gate 12-03)', async () => {
    const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    try {
      render(<StatementSheet {...props} />);
      await screen.findByText('Summer Fest Opening');
      expect(screen.getByRole('button', { name: 'Share PDF' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    } finally {
      native.mockRestore();
    }
  });

  it('one musician (their own statement): no picker', async () => {
    render(<StatementSheet {...props} musicians={[{ userId: 'u1', name: 'Marta C.' }]} />);
    await screen.findByText('Summer Fest Opening');
    expect(screen.queryByRole('group', { name: 'Musician' })).toBeNull();
  });

  it('says so when the statement could not load, and offers no download', async () => {
    getMemberStatement.mockResolvedValue({ data: [], error: new Error('offline') });
    render(<StatementSheet {...props} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Download PDF' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
