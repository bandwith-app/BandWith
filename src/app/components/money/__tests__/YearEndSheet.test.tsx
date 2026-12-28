/**
 * Plan F7 (decision D7): the "Exports & year-end" sheet. CSV files by
 * payment date and the totals per musician and deputy; for a US band the
 * W-9 tick and the 1099-NEC threshold, labeled "not tax advice"; for other
 * countries only the totals.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  rows: vi.fn(),
  pricing: vi.fn(),
  flags: vi.fn(),
  setW9: vi.fn(),
  share: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: mocks.share }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: mocks.rows }));
vi.mock('@/lib/services/pricing', async (orig) => ({ ...(await orig<typeof import('@/lib/services/pricing')>()), getBandPricing: mocks.pricing }));
vi.mock('@/lib/services/payeeTax', () => ({ getW9Flags: mocks.flags, setW9OnFile: mocks.setW9 }));

vi.setConfig({ testTimeout: 30_000 });

import { YearEndSheet } from '../YearEndSheet';
import { parseOverviewRows } from '@/lib/moneyOverview';

const rows = parseOverviewRows({
  gigs: [
    { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 3500, payment_status: 'paid', paid_on: '2026-07-05', client_name: 'City Parks' },
    { id: 'wedding', title: 'Hudson Valley Wedding', event_date: '2026-12-06', status: 'confirmed', event_type: 'wedding', currency: 'USD', fee: 3600, deposit_amount: 960, deposit_paid: true, deposit_paid_on: '2026-10-05', payment_status: 'partial', client_name: 'Emma Parker' },
  ],
  payouts: [
    { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 2000, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle' },
    { event_id: 'fest', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 250.5, paid_at: '2026-07-08T12:00:00Z', paid_on: '2026-07-08', paid_method: 'cash' },
    { event_id: 'wedding', user_id: 'marta', name: 'Marta C.', status: 'confirmed', fee: 250, paid_at: null },
  ],
  deputies: [{ event_id: 'wedding', deputy_id: 'd-dana', name: 'Dana Ruiz', fee: 220 }],
  expenses: [{ id: 'e1', event_id: 'fest', date: '2026-07-04', title: 'Mileage', category: 'TRAVEL', amount: 91.2, distance: 120, distance_unit: 'mi', distance_rate: 0.76 }],
});

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.rows.mockResolvedValue({ data: rows, missing: false, error: null });
  mocks.pricing.mockResolvedValue({ currency: 'USD', country: 'US' });
  mocks.flags.mockResolvedValue({ onFile: new Set(['member:marta']), missing: false, error: null });
  mocks.setW9.mockImplementation(async (_b: string, _k: string, _id: string, on: boolean) => ({ data: on, error: null }));
  mocks.share.mockResolvedValue('downloaded');
});
afterEach(() => {
  cleanup();
});

const open = () => render(<YearEndSheet open onClose={() => {}} bandId="band-1" bandName="Velvet Static" thisYear={2026} />);
const row = (key: string) => screen.getAllByTestId('year-end-row').find((r) => r.getAttribute('data-payee') === key)!;
// jsdom's Blob has no text(): read it with a FileReader.
const textOf = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^\uFEFF/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

describe('Year-end, the numbers not read', () => {
  it('says so in the shared box, and Try again reads them', async () => {
    mocks.rows.mockResolvedValueOnce({ data: null, missing: false, error: new Error('Failed to fetch') });
    open();
    const box = await screen.findByRole('alert');
    expect(box.hasAttribute('data-bw-load-failed')).toBe(true);
    fireEvent.click(within(box).getByRole('button', { name: 'Try again' }));
    expect((await screen.findAllByTestId('year-end-row')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('YearEndSheet (plan F7)', () => {
  it('a payout an admin closed is not in “Received”: said under the total and under the musician', async () => {
    mocks.rows.mockResolvedValue({ data: { ...rows, payouts: rows.payouts.map((p) => (p.userId === 'leo' ? { ...p, receivedAt: '2026-08-08T10:00:00Z', closedByAdmin: true } : p)) }, missing: false, error: null });
    open();
    await screen.findAllByTestId('year-end-row');
    expect(screen.getByTestId('year-end-paid').textContent).toBe('$250.50');
    expect(screen.getByTestId('year-end-closed-total').textContent).toBe('$2,000.00 closed by the admin');
    expect(within(row('member:leo')).getByTestId('year-end-closed').textContent).toBe('$2,000.00 closed by the admin');
    expect(within(row('member:marta')).queryByTestId('year-end-closed')).toBeNull();
  });

  it('asks for the chosen year and lists the totals per musician and deputy, with two decimals', async () => {
    open();
    await screen.findAllByTestId('year-end-row');
    expect(mocks.rows).toHaveBeenCalledWith('band-1', '2026-01-01', '2026-12-31');
    expect(row('member:leo').textContent).toContain('$2,000.00');
    expect(row('member:marta').textContent).toContain('$250.50');
    expect(row('member:marta').textContent).toContain('$250.00 still owed for 2026');
    expect(row('deputy:d-dana').textContent).toContain('$220.00');
    expect(row('deputy:d-dana').textContent).toContain('BandWith does not record money sent to subs');
    expect(screen.getByTestId('year-end-paid').textContent).toBe('$2,250.50');
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    await waitFor(() => expect(mocks.rows).toHaveBeenCalledWith('band-1', '2025-01-01', '2025-12-31'));
  });

  it('US band: the W-9 tick per musician, who reaches the 1099-NEC threshold, and "not tax advice"', async () => {
    open();
    await screen.findByTestId('year-end-us-note');
    // Leo was paid exactly $2,000 in 2026: at the threshold, and his W-9 is not on file.
    expect(within(row('member:leo')).getByText('1099-NEC')).toBeTruthy();
    expect(within(row('member:leo')).getByText('W-9 missing')).toBeTruthy();
    expect(within(row('member:marta')).queryByText('1099-NEC')).toBeNull();
    expect((within(row('member:marta')).getByRole('switch') as HTMLElement).getAttribute('aria-checked')).toBe('true');
    expect((within(row('member:leo')).getByRole('switch') as HTMLElement).getAttribute('aria-checked')).toBe('false');
    const note = screen.getByTestId('year-end-us-note').textContent ?? '';
    expect(note).toContain('1099-NEC threshold for payments made in 2026: $2,000.00');
    expect(note).toContain('not tax advice');
    expect(note).toContain('never the form');
  });

  it('ticking "W-9 on file" saves it for that musician and clears the warning', async () => {
    open();
    await screen.findByTestId('year-end-us-note');
    fireEvent.click(within(row('member:leo')).getByRole('switch'));
    await waitFor(() => expect(mocks.setW9).toHaveBeenCalledWith('band-1', 'member', 'leo', true));
    await waitFor(() => expect(within(row('member:leo')).queryByText('W-9 missing')).toBeNull());
    expect(within(row('member:leo')).getByText('1099-NEC')).toBeTruthy();
    fireEvent.click(within(row('deputy:d-dana')).getByRole('switch'));
    await waitFor(() => expect(mocks.setW9).toHaveBeenCalledWith('band-1', 'deputy', 'd-dana', true));
  });

  it('a tick that could not be saved stays as it was', async () => {
    mocks.setW9.mockResolvedValue({ data: null, error: new Error('Only band admins can change the W-9 flag') });
    open();
    await screen.findByTestId('year-end-us-note');
    fireEvent.click(within(row('member:leo')).getByRole('switch'));
    await screen.findByText('Could not save. Try again.');
    expect((within(row('member:leo')).getByRole('switch') as HTMLElement).getAttribute('aria-checked')).toBe('false');
  });

  it('another country: totals per musician only, no W-9, no 1099', async () => {
    mocks.pricing.mockResolvedValue({ currency: 'EUR', country: 'IT' });
    // The band's gigs with no currency saved: in the band's (euros).
    mocks.rows.mockResolvedValue({ data: { ...rows, gigs: rows.gigs.map((g) => ({ ...g, currency: null })) }, missing: false, error: null });
    open();
    await screen.findAllByTestId('year-end-row');
    await waitFor(() => expect(screen.getByTestId('year-end-paid').textContent).toBe('€2,250.50'));
    expect(screen.queryByTestId('year-end-us-note')).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(document.body.textContent).not.toContain('1099');
    expect(document.body.textContent).not.toContain('W-9');
    fireEvent.click(screen.getByRole('button', { name: 'Download: Year-end totals (CSV)' }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalled());
    const csv = await textOf(mocks.share.mock.calls[0][0]);
    expect(csv).not.toContain('W-9');
    expect(csv).not.toContain('1099');
    expect(csv).toContain('Leo M.,Musician,1,2000.00,0.00,,EUR');
  });

  it('a US band on a database before 213: the totals, and a line saying the W-9 flags come later', async () => {
    mocks.flags.mockResolvedValue({ onFile: new Set(), missing: true, error: null });
    open();
    await screen.findByTestId('year-end-w9-later');
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByTestId('year-end-us-note')).toBeNull();
    expect(row('member:leo').textContent).toContain('$2,000.00');
  });

  it('downloads the three CSV files by payment date and the year-end totals', async () => {
    open();
    await screen.findByTestId('year-end-us-note');
    fireEvent.click(screen.getByTestId('export-income'));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId('export-expenses'));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTestId('export-payouts'));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(3));
    fireEvent.click(screen.getByRole('button', { name: 'Download: Year-end totals (CSV)' }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(4));
    const [income, expenses, payouts, yearEnd] = mocks.share.mock.calls;
    expect([income[1], expenses[1], payouts[1], yearEnd[1]]).toEqual([
      'Velvet_Static_income_2026.csv',
      'Velvet_Static_expenses_2026.csv',
      'Velvet_Static_payouts_2026.csv',
      'Velvet_Static_year_end_2026.csv',
    ]);
    expect((income[0] as Blob).type).toContain('text/csv');
    expect(await textOf(income[0])).toContain('2026-07-05,2026-07-04,Summer Fest Opening,City Parks,Payment,3500.00,USD,');
    expect(await textOf(income[0])).toContain('2026-10-05,2026-12-06,Hudson Valley Wedding,Emma Parker,Deposit,960.00,USD,');
    // Mileage keeps the recorded rate; the IRS rate comes from the one dated table.
    expect(await textOf(expenses[0])).toContain('2026-07-04,TRAVEL,Mileage,Summer Fest Opening,91.20,USD,120,mi,0.76,0.76');
    expect(await textOf(payouts[0])).toContain('2026-07-06,Leo M.,Summer Fest Opening,2026-07-04,2000.00,USD,Zelle');
    const pack = await textOf(yearEnd[0]);
    expect(pack).toContain('Leo M.,Musician,1,2000.00,0.00,,USD,No,Yes');
    expect(pack).toContain('Marta C.,Musician,2,250.50,250.00,,USD,Yes,No');
    expect(pack).toContain('1099-NEC threshold for payments made in 2026: $2,000.00');
    expect(pack).toContain('not tax advice');
  });

  // Block 7 review H1 (180): a gig saved in euros in a dollar band was added into the dollars.
  it('a gig in euros: its money apart, in euros, never in the dollar total nor the 1099 check', async () => {
    const abroad = parseOverviewRows({
      gigs: [
        { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 3500, payment_status: 'paid', paid_on: '2026-07-05', client_name: 'City Parks' },
        { id: 'lyon', title: 'Festival Lyon', event_date: '2026-10-17', status: 'completed', event_type: 'festival', currency: 'EUR', fee: 3000, payment_status: 'paid', paid_on: '2026-10-20', client_name: 'Festival Lyon' },
      ],
      payouts: [
        { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 2000, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle' },
        { event_id: 'lyon', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 2500, paid_at: '2026-10-21T10:00:00Z', paid_on: '2026-10-21', paid_method: 'bank' },
      ],
      deputies: [],
      expenses: [],
    });
    mocks.rows.mockResolvedValue({ data: abroad, missing: false, error: null });
    open();
    await screen.findByTestId('year-end-us-note');
    expect(screen.getByTestId('year-end-paid').textContent).toBe('$2,000.00 · €2,500.00');
    const nina = row('member:nina');
    expect(nina.textContent).toContain('Also on gigs in other currencies: Received €2,500.00 · still owed €0.00');
    expect(nina.textContent).not.toContain('$');
    expect(within(nina).queryByText('1099-NEC')).toBeNull();
    fireEvent.click(screen.getByTestId('export-income'));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(1));
    const income = await textOf(mocks.share.mock.calls[0][0]);
    expect(income).toContain('Festival Lyon,Payment,3000.00,EUR,');
    expect(income).toContain(',,,,Total,3500.00,USD,');
    expect(income).toContain(',,,,Total,3000.00,EUR,');
    fireEvent.click(screen.getByRole('button', { name: 'Download: Year-end totals (CSV)' }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(2));
    const pack = await textOf(mocks.share.mock.calls[1][0]);
    expect(pack).toContain('Nina K.,Musician,1,2500.00,0.00,,EUR,,');
    expect(pack).toContain('Total,,,2000.00,0.00,0.00,USD,,');
    expect(pack).toContain('Total,,,2500.00,0.00,0.00,EUR,,');
  });

  // Review M3: a member's euros showed paid + still to pay + sent-not-confirmed as one figure, and the
  // waiting note left the euros sent and not confirmed out.
  it('other currencies: paid, still to pay and sent-not-confirmed apart, per currency; the waiting note has them too', async () => {
    const abroad = parseOverviewRows({
      gigs: [
        { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 3500, payment_status: 'paid', paid_on: '2026-07-05', client_name: 'City Parks' },
        { id: 'lyon', title: 'Festival Lyon', event_date: '2026-10-17', status: 'completed', event_type: 'festival', currency: 'EUR', fee: 3000, payment_status: 'paid', paid_on: '2026-10-20', client_name: 'Festival Lyon' },
        { id: 'nice', title: 'Jazz à Nice', event_date: '2026-11-07', status: 'completed', event_type: 'festival', currency: 'EUR', fee: 2000, payment_status: 'pending', client_name: 'Nice Jazz' },
        { id: 'paris', title: 'Paris Club Night', event_date: '2026-11-21', status: 'completed', event_type: 'club', currency: 'EUR', fee: 1500, payment_status: 'pending', client_name: 'Le Duc' },
      ],
      payouts: [
        { event_id: 'fest', user_id: 'leo', name: 'Leo M.', status: 'confirmed', fee: 100, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle', received_at: null },
        { event_id: 'lyon', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 2500, paid_at: '2026-10-21T10:00:00Z', paid_on: '2026-10-21', paid_method: 'bank' },
        { event_id: 'nice', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 300, paid_at: null },
        { event_id: 'paris', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 200, paid_at: '2026-11-22T10:00:00Z', paid_on: '2026-11-22', paid_method: 'bank', received_at: null },
      ],
      deputies: [],
      expenses: [],
    });
    mocks.rows.mockResolvedValue({ data: abroad, missing: false, error: null });
    open();
    await screen.findByTestId('year-end-us-note');
    const nina = row('member:nina');
    expect(nina.textContent).not.toContain('€3,000.00');
    const eur = within(nina).getByTestId('year-end-other');
    expect(eur.getAttribute('data-currency')).toBe('EUR');
    expect(eur.textContent).toContain('Received €2,500.00 · still owed €300.00');
    expect(within(eur).getByTestId('year-end-unconfirmed').textContent).toBe('Sent, not received yet: €200.00');
    expect(nina.textContent).not.toContain('$');
    const waiting = screen.getByTestId('year-end-waiting').textContent!;
    expect(waiting).toContain('$100.00 · €200.00');
  });

  // Review 12-21 (4): only sent money in another currency: no "Paid €0.00 · still owed €0.00" line.
  it('another currency with only sent-not-confirmed money shows just that line', async () => {
    const abroad = parseOverviewRows({
      gigs: [
        { id: 'fest', title: 'Summer Fest Opening', event_date: '2026-07-04', status: 'completed', event_type: 'festival', currency: 'USD', fee: 3500, payment_status: 'paid', paid_on: '2026-07-05', client_name: 'City Parks' },
        { id: 'paris', title: 'Paris Club Night', event_date: '2026-11-21', status: 'completed', event_type: 'club', currency: 'EUR', fee: 1500, payment_status: 'paid', paid_on: '2026-11-22', client_name: 'Le Duc' },
      ],
      payouts: [
        { event_id: 'fest', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 100, paid_at: '2026-07-06T10:00:00Z', paid_on: '2026-07-06', paid_method: 'zelle', received_at: '2026-07-07T10:00:00Z' },
        { event_id: 'paris', user_id: 'nina', name: 'Nina K.', status: 'confirmed', fee: 200, paid_at: '2026-11-22T10:00:00Z', paid_on: '2026-11-22', paid_method: 'bank', received_at: null },
      ],
      deputies: [],
      expenses: [],
    });
    mocks.rows.mockResolvedValue({ data: abroad, missing: false, error: null });
    open();
    await screen.findByTestId('year-end-us-note');
    const eur = within(row('member:nina')).getByTestId('year-end-other');
    expect(eur.textContent).not.toContain('Received €0.00');
    expect(within(eur).getByTestId('year-end-unconfirmed').textContent).toBe('Sent, not received yet: €200.00');
  });

  it('before 212 there is nothing to export yet, and it says so', async () => {
    mocks.rows.mockResolvedValue({ data: null, missing: true, error: null });
    open();
    await screen.findByText('Exports arrive with the next update.');
    expect(screen.queryByTestId('export-income')).toBeNull();
  });
});

describe('US tax words only for a US band', () => {
  const at = (timeZone: string | null) => render(<YearEndSheet open onClose={() => {}} bandId="band-1" bandName="Velvet Static" thisYear={2026} timeZone={timeZone} />);
  it('a New Zealand band in US dollars never reads them', async () => {
    mocks.pricing.mockResolvedValue({ currency: 'USD' });
    at('Pacific/Auckland');
    await screen.findAllByTestId('year-end-row');
    expect(document.body.textContent).not.toMatch(/1099|W-9/);
  });
  it('an American band in euros with no country does', async () => {
    mocks.pricing.mockResolvedValue({ currency: 'EUR' });
    at('America/Chicago');
    await screen.findAllByTestId('year-end-row');
    await waitFor(() => expect(document.body.textContent).toMatch(/1099-NEC/));
  });
});
