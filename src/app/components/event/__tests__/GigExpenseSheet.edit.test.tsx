/**
 * 185 (Dec 20 feedback): a gig expense can be corrected, not only deleted.
 * Tapping the row in Fee & payouts opens it in the expense sheet with its
 * fields filled in; Save updates that row, Delete goes through the caller.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const addGigExpense = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
const updateGigExpense = vi.fn(async (_opened: GigExpense, row: Record<string, unknown>, _mine?: Record<string, unknown>): Promise<Record<string, unknown>> => ({ data: row, error: null, sent: {} }));
vi.mock('@/lib/services/transactions', () => ({
  addGigExpense: (row: Record<string, unknown>) => addGigExpense(row),
  updateGigExpense: (opened: GigExpense, row: Record<string, unknown>, mine?: Record<string, unknown>) => updateGigExpense(opened, row, mine),
}));

// Rendering the sheet is slow on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

import { GigExpenseSheet, isAutoCommissionTitle } from '../GigExpenseSheet';
import dictIt from '@/lib/i18n/locales/it';
import dictEs from '@/lib/i18n/locales/es';
import dictDe from '@/lib/i18n/locales/de';
import dictFr from '@/lib/i18n/locales/fr';
import dictPt from '@/lib/i18n/locales/pt';
import { FeePayoutsContent } from '../FeePayoutsContent';
import type { GigExpense } from '@/lib/services/transactions';

const money = (n: number) => `$${n.toFixed(2)}`;
const parking: GigExpense = { id: 'x40', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-11-10' };

describe('a gig expense can be edited (185)', () => {
  beforeEach(() => {
    addGigExpense.mockClear();
    updateGigExpense.mockClear();
  });

  it('Fee & payouts: tapping an expense opens it', () => {
    const onEditExpense = vi.fn();
    render(
      <FeePayoutsContent
        isAdmin
        feeLabel="Band fee"
        feeValue="$1,000"
        members={[]}
        bandFund={960}
        bandFundPct={96}
        paidSupported={false}
        formatMoney={money}
        expenses={[parking]}
        onAddExpense={() => {}}
        onDeleteExpense={() => {}}
        onEditExpense={onEditExpense}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Parking' }));
    expect(onEditExpense).toHaveBeenCalledWith('x40');
  });

  // Review L8: the row's button named only the expense; its kind and amount were hidden from screen readers.
  it('Fee & payouts: the expense button also says its kind and amount', () => {
    render(
      <FeePayoutsContent
        isAdmin
        feeLabel="Band fee"
        feeValue="$1,000"
        members={[]}
        bandFund={960}
        bandFundPct={96}
        paidSupported={false}
        formatMoney={money}
        expenses={[parking]}
        onAddExpense={() => {}}
        onDeleteExpense={() => {}}
        onEditExpense={() => {}}
      />,
    );
    const row = screen.getByRole('button', { name: 'Edit Parking' });
    expect(row.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit Parking', description: 'Parking & tolls −$40.00' })).toBe(row);
  });

  it('the sheet opens filled in; Save updates the same row with the new amount', async () => {
    const onSaved = vi.fn();
    render(
      <GigExpenseSheet
        open
        onClose={() => {}}
        onSaved={onSaved}
        bandId="b1"
        eventId="e1"
        date="2026-11-10"
        fee={1000}
        unit="mi"
        formatMoney={money}
        expense={parking}
        onDelete={() => {}}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Edit expense' })).toBeTruthy();
    const amount = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(amount.value).toBe('40');
    fireEvent.change(amount, { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(addGigExpense).not.toHaveBeenCalled();
    expect(updateGigExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'x40' }), expect.objectContaining({ amount: 45, category: 'PARKING', title: 'Parking', date: '2026-11-10' }), undefined);
  });

  it('a travel expense saved as an amount stays an amount; Delete is handed to the caller', async () => {
    const onDelete = vi.fn();
    const van: GigExpense = { id: 'x180', title: 'Van rental', amount: 180, category: 'travel', date: '2026-10-02' };
    render(
      <GigExpenseSheet open onClose={() => {}} onSaved={() => {}} bandId="b1" eventId="e1" date="2026-10-02" fee={2400} unit="mi" formatMoney={money} expense={van} onDelete={onDelete} />,
    );
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('180');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith('x180');
  });

  // Review M2: a commission saved as $100 (10% of an earlier $1,000 fee) on a gig now at $2,400.
  const commission: GigExpense = { id: 'x100', title: 'Commission 10%', amount: 100, category: 'COMMISSION', date: '2026-11-10' };
  const sheet = (expense: GigExpense, fee: number, unit: 'mi' | 'km' = 'mi', onSaved = vi.fn()) =>
    render(
      <GigExpenseSheet open onClose={() => {}} onSaved={onSaved} bandId="b1" eventId="e1" date="2026-11-10" fee={fee} unit={unit} formatMoney={money} expense={expense} onDelete={() => {}} />,
    );

  it('a commission with only its description changed keeps its amount, and its made-up title is not prefilled', async () => {
    const onSaved = vi.fn();
    sheet(commission, 2400, 'mi', onSaved);
    const description = (screen.getByLabelText('Description (optional)') as HTMLInputElement).value;
    // Nothing changed yet: Save waits (12-26).
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Agency share' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const row = updateGigExpense.mock.calls[0][1];
    // Not $100.08 (4.17% of $2,400 worked out again).
    expect(row.amount).toBe(100);
    // The made-up title is not prefilled as if the admin had typed it.
    expect(description).toBe('');
    expect(row.title).toBe('Agency share');
  });

  // Review L10: a title the app made in another language ("Comisión 4.17%") was kept as if typed.
  it('a commission title the app made in another language follows the percent too', async () => {
    const onSaved = vi.fn();
    sheet({ ...commission, title: 'Comisión 4.17%' }, 2400, 'mi', onSaved);
    expect((screen.getByLabelText('Description (optional)') as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText(/^Percent of the gig fee/), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(String(updateGigExpense.mock.calls[0][1].title)).toBe('Commission 5%');
  });

  it('every app language’s “Commission” is told apart as made by the app (review L10)', () => {
    for (const dict of [dictIt, dictEs, dictDe, dictFr, dictPt] as Record<string, string>[]) {
      expect(isAutoCommissionTitle(`${dict['Commission']} 10%`), dict['Commission']).toBe(true);
      expect(isAutoCommissionTitle(`${dict['Commission']} 12,5 %`), dict['Commission']).toBe(true);
    }
    expect(isAutoCommissionTitle('Commission 10%')).toBe(true);
    expect(isAutoCommissionTitle('Agency commission for May')).toBe(false);
  });

  it('a commission whose percent is changed is worked out again, title included', async () => {
    const onSaved = vi.fn();
    sheet(commission, 2400, 'mi', onSaved);
    fireEvent.change(screen.getByLabelText(/^Percent of the gig fee/), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateGigExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'x100' }), expect.objectContaining({ amount: 120, title: 'Commission 5%' }), undefined);
  });

  it('a commission on a gig with no fee is edited as an amount, and can be saved', async () => {
    const onSaved = vi.fn();
    sheet(commission, 0, 'mi', onSaved);
    const amount = screen.getByLabelText('Amount') as HTMLInputElement;
    expect(amount.value).toBe('100');
    fireEvent.change(amount, { target: { value: '90' } });
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save.hasAttribute('disabled')).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateGigExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'x100' }), expect.objectContaining({ amount: 90, category: 'COMMISSION' }), undefined);
  });

  // Review L5: a mileage row saved in kilometers stays in kilometers in a band that now drives miles.
  it('mileage is edited in the unit it was saved in', async () => {
    const onSaved = vi.fn();
    const drive: GigExpense = { id: 'x50', title: 'Mileage', amount: 50, category: 'TRAVEL', date: '2026-11-10', distance: 100, distance_unit: 'km', distance_rate: 0.5 };
    sheet(drive, 1000, 'mi', onSaved);
    const km = screen.getByLabelText('Kilometers') as HTMLInputElement;
    expect(km.value).toBe('100');
    expect(screen.getByLabelText('Rate per km')).toBeTruthy();
    fireEvent.change(km, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateGigExpense).toHaveBeenCalledWith(expect.objectContaining({ id: 'x50' }), expect.objectContaining({ distance: 120, distance_unit: 'km', distance_rate: 0.5, amount: 60 }), undefined);
  });

  // Second review of train 4: the sheet wrote its whole row over what Money had saved meanwhile.
  it('someone else changed the amount meanwhile: said, my amount stays typed, and saving again goes over theirs', async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();
    updateGigExpense.mockResolvedValueOnce({ data: null, error: null, changed: { ...parking, title: 'Parking, two cars', amount: 80 }, sent: { amount: 45 } });
    render(
      <GigExpenseSheet open onClose={onClose} onSaved={onSaved} bandId="b1" eventId="e1" date="2026-11-10" fee={1000} unit="mi" formatMoney={money} expense={parking} onDelete={() => {}} />,
    );
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Someone else changed this transaction meanwhile\. It’s now Parking, two cars · Parking & tolls · \$80\.00/);
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('45');
    expect((screen.getByLabelText('Description (optional)') as HTMLInputElement).value).toBe('Parking, two cars');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateGigExpense.mock.calls[1].slice(0, 2)).toMatchObject([{ id: 'x40', amount: 80 }, { amount: 45, title: 'Parking, two cars' }]);
  });

  it('an amount typed while the save runs stays when theirs comes back', async () => {
    let answer: (v: Record<string, unknown>) => void = () => {};
    updateGigExpense.mockReturnValueOnce(new Promise((r) => { answer = r; }));
    sheet(parking, 1000);
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Garage' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateGigExpense).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45' } });
    answer({ data: null, error: null, changed: { ...parking, title: 'Parking lot', amount: 42 }, sent: {} });
    await screen.findByText(/Someone else changed this transaction meanwhile/);
    expect((screen.getByLabelText('Amount') as HTMLInputElement).value).toBe('45');
  });

  it('a percent changed and typed back does not work out their amount again', async () => {
    const onSaved = vi.fn();
    const saved: GigExpense = { ...commission, title: 'Agency', amount: 200 };
    updateGigExpense.mockResolvedValueOnce({ data: null, error: null, changed: { ...saved, title: 'Booking agency', amount: 333.33 }, sent: {} });
    sheet(saved, 2000, 'mi', onSaved);
    const pct = screen.getByLabelText(/^Percent of the gig fee/);
    fireEvent.change(pct, { target: { value: '12' } });
    fireEvent.change(pct, { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Agency, March' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText(/Someone else changed this transaction meanwhile/);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateGigExpense).toHaveBeenCalledTimes(2));
    expect(updateGigExpense.mock.calls[1][1]).toMatchObject({ amount: 333.33, title: 'Agency, March' });
  });

  it('a ledger category without a chip stays', async () => {
    const onSaved = vi.fn();
    sheet({ ...parking, category: 'INSURANCE' }, 1000, 'mi', onSaved);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(updateGigExpense.mock.calls[0][1].category).toBe('INSURANCE');
  });
});
