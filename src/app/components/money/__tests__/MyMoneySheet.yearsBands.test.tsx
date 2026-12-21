/**
 * Case 187 (feedback 12-20): "My money" offered this year and last only, one
 * band at a time; older years only through "Another period" and typed dates.
 * Now the year chooser has every year with gigs, and a member of several bands
 * picks one band or "All bands", with a line per band.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const getMemberStatement = vi.fn();
const getMemberStatementYears = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/services/memberStatementYears', () => ({ getMemberStatementYears: (...a: unknown[]) => getMemberStatementYears(...a) }));
vi.mock('@/lib/services/payouts', () => ({
  getMemberStatement: (...a: unknown[]) => getMemberStatement(...a),
  getMyPayoutPref: async () => ({ data: null, error: null, supported: true }),
  setMyPayoutPref: vi.fn(),
  confirmPayoutReceived: vi.fn(),
  getPayoutNotes: async () => ({ data: [], error: null, supported: false }),
  flagPayout: async () => ({ flaggedAt: null, error: null }),
}));

import { MyMoneySheet } from '../MyMoneySheet';
import { setActiveCurrency } from '@/lib/currency';

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const row = (eventId: string, title: string, date: string, fee: number) => ({ eventId, title, date, venue: null, fee, paidAt: null, method: null, paidOn: null, note: null });
const byBand: Record<string, ReturnType<typeof row>[]> = {
  b1: [row('v1', 'Brooklyn Bowl', '2026-10-02', 2400), row('v0', 'Holiday show 2024', '2024-12-14', 300)],
  b2: [row('n1', 'Night Owls at the Bell House', '2026-09-12', 900)],
};
const props = { open: true, onClose: () => {}, bandId: 'b1', bandName: 'Velvet Static', userId: 'me', name: 'Leo M.', today: '2026-12-01', formatMoney: money };
const bands = [
  { id: 'b1', name: 'Velvet Static', currency: 'USD' },
  { id: 'b2', name: 'Night Owls', currency: 'USD' },
];

beforeEach(() => {
  setActiveCurrency('USD');
  getMemberStatement.mockReset();
  getMemberStatement.mockImplementation(async (band: string, _u: string, from: string, to: string) => ({
    data: (byBand[band] ?? []).filter((r) => r.date >= from && r.date <= to),
    error: null,
  }));
  getMemberStatementYears.mockReset();
  getMemberStatementYears.mockImplementation(async (band: string) => ({ years: [...new Set((byBand[band] ?? []).map((r) => Number(r.date.slice(0, 4))))], error: null }));
});

describe('187: every year with gigs, and every band', () => {
  it('an older year with gigs is in the chooser, no dates to type', async () => {
    render(<MyMoneySheet {...props} />);
    const years = within(screen.getByRole('group', { name: 'Year' }));
    fireEvent.click(await years.findByRole('button', { name: '2024' }));
    await waitFor(() => expect(getMemberStatement).toHaveBeenLastCalledWith('b1', 'me', '2024-01-01', '2024-12-31'));
    expect(await screen.findByText('Holiday show 2024')).toBeTruthy();
  });

  it('All bands: the totals of every band, with a line per band', async () => {
    render(<MyMoneySheet {...props} bands={bands} />);
    const pick = within(screen.getByRole('group', { name: 'Band' }));
    expect(pick.getAllByRole('button').map((b) => b.textContent)).toEqual(['All bands', 'Velvet Static', 'Night Owls']);
    fireEvent.click(pick.getByRole('button', { name: 'All bands' }));
    await screen.findByText('Night Owls at the Bell House');
    expect(getMemberStatement).toHaveBeenCalledWith('b2', 'me', '2026-01-01', '2026-12-31');
    expect(within(screen.getByTestId('my-money-total')).getByLabelText('$3,300')).toBeTruthy();
    const lines = screen.getAllByTestId('my-money-band-row').map((l) => l.textContent);
    expect(lines).toEqual([expect.stringContaining('Velvet Static'), expect.stringContaining('Night Owls')]);
    expect(lines[0]).toContain('$2,400');
    expect(lines[1]).toContain('$900');
  });

  it('one other band: only its gigs', async () => {
    render(<MyMoneySheet {...props} bands={bands} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Band' })).getByRole('button', { name: 'Night Owls' }));
    await screen.findByText('Night Owls at the Bell House');
    expect(screen.queryByText('Brooklyn Bowl')).toBeNull();
  });
});

// Block 7 review L5: in All bands "Another period" opened one band's statement, the gig list did not
// say which band, and a band missing from the list had no chip selected.
describe('review L5: All bands', () => {
  it('each gig says its band, and a custom period asks to pick one band first', async () => {
    render(<MyMoneySheet {...props} bands={bands} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Band' })).getByRole('button', { name: 'All bands' }));
    const row = (await screen.findByText('Night Owls at the Bell House')).closest('li')!;
    expect(row.textContent).toContain('Night Owls ·');
    expect(screen.getByText('Brooklyn Bowl').closest('li')!.textContent).toContain('Velvet Static');
    expect(screen.queryByRole('button', { name: 'Another period' })).toBeNull();
    expect(screen.getByTestId('my-money-period-hint').textContent).toBe('For another period, pick one band.');
    fireEvent.click(within(screen.getByRole('group', { name: 'Band' })).getByRole('button', { name: 'Night Owls' }));
    expect(screen.getByRole('button', { name: 'Another period' })).toBeTruthy();
    expect(screen.queryByText('Night Owls ·', { exact: false })).toBeNull();
  });

  it('the band it opened for is a chip, selected, even when the list does not have it', async () => {
    render(<MyMoneySheet {...props} bandId="b3" bandName="Brass Pals" bands={bands} />);
    const chip = within(screen.getByRole('group', { name: 'Band' })).getByRole('button', { name: 'Brass Pals' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });

  // Review L12: with no band name handed in, that chip was blank.
  it('the band it opened for, with no name known, reads “This band”', async () => {
    render(<MyMoneySheet {...props} bandId="b3" bandName={null} bands={bands} />);
    const chip = within(screen.getByRole('group', { name: 'Band' })).getByRole('button', { name: 'This band' });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
  });
});

