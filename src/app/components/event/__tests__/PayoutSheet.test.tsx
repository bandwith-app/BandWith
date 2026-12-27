/**
 * Plan F3: marking a musician paid records how (Zelle, Venmo, PayPal, cash,
 * check, bank transfer), when (today unless changed) and an optional note;
 * the row then reads "Received · Zelle · Nov 28". A member sees only their own.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { PayoutSheet } from '../PayoutSheet';
import { FeePayoutsContent } from '../FeePayoutsContent';
import type { ResolvedMember } from '../parts';

// These gigs are of late 2026: read in December, whatever day the tests run (in January a date says its year).
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T17:00:00Z') }); });
afterAll(() => { vi.useRealTimers(); });

const money = (n: number) => `$${n.toFixed(2)}`;
const member = (over: Partial<ResolvedMember>): ResolvedMember => ({ userId: 'u1', name: 'Marta C.', initials: 'MC', role: 'Drums', status: 'confirmed', fee: 250, paidAt: null, ...over });

beforeEach(() => localStorage.clear());

// Simulator gate 12-18 #1: a £325 payout and a musician on Venmo (USD only).
describe('the payout sheet: a method that cannot pay this currency', () => {
  it('no "Open and pay" with a dollar amount: the handle is copied and the sheet says why', () => {
    const pay = { name: 'Marta C.', pref: { method: 'venmo' as const, handle: '@Marta-C' }, amount: 325, currency: 'GBP', note: 'Camden Assembly · Dec 6' };
    render(<PayoutSheet open onClose={() => {}} who="Marta C." amount="£325" today="2026-12-01" onConfirm={() => {}} pay={pay} />);
    const block = within(screen.getByTestId('pay-block'));
    expect(block.queryByRole('button', { name: 'Open and pay' })).toBeNull();
    expect(block.getByRole('button', { name: 'Copy and pay' })).toBeTruthy();
    expect(block.getByText('Venmo pays only in USD and this payout is in GBP. Agree with Marta C. how to send it.')).toBeTruthy();
  });
});

describe('the payout sheet', () => {
  it('offers the six methods, today as the date, and hands back what was entered', () => {
    const onConfirm = vi.fn();
    render(<PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-01" onConfirm={onConfirm} />);
    const methods = within(screen.getByRole('group', { name: 'How it was sent' }));
    for (const m of ['Zelle', 'Venmo', 'PayPal', 'Cash', 'Check', 'Bank transfer']) expect(methods.getByRole('button', { name: m })).toBeTruthy();
    const date = screen.getByLabelText('Sent on') as HTMLInputElement;
    expect(date.value).toBe('2026-12-01');
    expect(date.max).toBe('2026-12-01');
    fireEvent.click(methods.getByRole('button', { name: 'Zelle' }));
    fireEvent.change(date, { target: { value: '2026-11-28' } });
    const note = screen.getByLabelText('Note (optional)') as HTMLInputElement;
    expect(note.maxLength).toBe(120);
    fireEvent.change(note, { target: { value: ' Sent after the gig ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
    expect(onConfirm).toHaveBeenCalledWith({ method: 'zelle', paidOn: '2026-11-28', note: 'Sent after the gig' });
  });

  it('says who and how much, and that the musician sees the note', () => {
    render(<PayoutSheet open onClose={() => {}} who="4 musicians" amount="$1,050.00" today="2026-12-01" onConfirm={() => {}} />);
    expect(screen.getByText('4 musicians')).toBeTruthy();
    expect(screen.getByText('$1,050.00')).toBeTruthy();
    expect(screen.getByText(/The musician sees this on their statement/)).toBeTruthy();
    expect(screen.getByText(/BandWith keeps the record; it does not send money/)).toBeTruthy();
  });

  it('remembers the method used last', () => {
    const first = render(<PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-01" onConfirm={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Venmo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' }));
    first.unmount();
    render(<PayoutSheet open onClose={() => {}} who="Jonah R." amount="$250.00" today="2026-12-01" onConfirm={() => {}} />);
    expect(screen.getByRole('button', { name: 'Venmo' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('correcting a payout starts from what was saved', () => {
    const onConfirm = vi.fn();
    render(
      <PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-01" editing
        initial={{ method: 'check', paidOn: '2026-11-20', note: 'Check #1042' }} onConfirm={onConfirm} />,
    );
    expect(screen.getByRole('button', { name: 'Check' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Sent on') as HTMLInputElement).value).toBe('2026-11-20');
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onConfirm).toHaveBeenCalledWith({ method: null, paidOn: '2026-11-20', note: 'Check #1042' });
  });

  it('a date after today cannot be saved', () => {
    const onConfirm = vi.fn();
    render(<PayoutSheet open onClose={() => {}} who="Marta C." amount="$250.00" today="2026-12-01" onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText('Sent on'), { target: { value: '2026-12-24' } });
    expect((screen.getByRole('button', { name: 'Mark as sent' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Fee & payouts: how and when', () => {
  const base = { feeLabel: 'Band fee', feeValue: '$3,600', bandFund: 0, bandFundPct: null, paidSupported: true, formatMoney: money };

  it('a paid musician reads "Received · Zelle · Nov 28"; an unpaid one reads owed', () => {
    render(
      <FeePayoutsContent {...base} isAdmin members={[
        member({ paidAt: '2026-11-28T20:00:00Z', paidMethod: 'zelle', paidOn: '2026-11-28', paidNote: 'Sent after the gig' }),
        member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', role: 'Bass' }),
      ]} onSetPaid={() => {}} />,
    );
    expect(screen.getByText('Received · Zelle · Nov 28')).toBeTruthy();
    expect(screen.getByText('Sent after the gig')).toBeTruthy();
    // UX audit 12-15 D-7: not paid yet after the gig reads OWED (PENDING is the RSVP word).
    expect(screen.getAllByText('OWED')).toHaveLength(1);
  });

  it('ticking asks how and when; the paid line opens the same sheet to correct it', () => {
    const onSetPaid = vi.fn();
    const onEditPayout = vi.fn();
    render(
      <FeePayoutsContent {...base} isAdmin members={[
        member({ paidAt: '2026-11-28T20:00:00Z', paidMethod: 'zelle', paidOn: '2026-11-28' }),
        member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', role: 'Bass' }),
      ]} onSetPaid={onSetPaid} onEditPayout={onEditPayout} />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Received: Jonah R.' }));
    expect(onSetPaid).toHaveBeenCalledWith('u2', true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the payout of Marta C.' }));
    expect(onEditPayout).toHaveBeenCalledWith('u1');
  });

  it('admins reach the statements from the sheet', () => {
    const onStatements = vi.fn();
    render(<FeePayoutsContent {...base} isAdmin members={[member({})]} onSetPaid={() => {}} onStatements={onStatements} />);
    fireEvent.click(screen.getByRole('button', { name: 'Musician statements' }));
    expect(onStatements).toHaveBeenCalled();
  });

  it('a member sees how and when they were paid, and nobody else', () => {
    render(
      <FeePayoutsContent {...base} isAdmin={false} feeLabel="Your assigned fee" feeValue="$250" members={[
        member({ userId: 'me', name: 'Me', paidAt: '2026-11-28T20:00:00Z', paidMethod: 'cash', paidOn: '2026-11-28', paidNote: 'At load-out' }),
        member({ userId: 'u2', name: 'Jonah R.', initials: 'JR', role: 'Bass', paidAt: '2026-11-27T20:00:00Z', paidMethod: 'venmo', paidOn: '2026-11-27', paidNote: 'Secret' }),
      ]} ownPayout={{ paidAt: '2026-11-28T20:00:00Z', paidMethod: 'cash', paidOn: '2026-11-28', paidNote: 'At load-out' }} />,
    );
    expect(screen.getByText('Received · Cash · Nov 28')).toBeTruthy();
    expect(screen.getByText('At load-out')).toBeTruthy();
    expect(screen.queryByText(/Jonah/)).toBeNull();
    expect(screen.queryByText(/Venmo/)).toBeNull();
    expect(screen.queryByText('Secret')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Musician statements' })).toBeNull();
  });
});

// 12-20 #118: the sheet must not close under a payout that is still saving.
describe('the payout sheet while it saves', () => {
  const scrim = () => document.querySelector('.bw-rail-sheet.fixed') as HTMLElement;
  const sheet = (saving: boolean, onClose: () => void) => (
    <PayoutSheet open onClose={onClose} who="Marta C." amount="$250.00" today="2026-12-01" onConfirm={() => {}} saving={saving} />
  );

  it('the X and a tap outside do nothing while saving, and close it once the save is done', () => {
    const onClose = vi.fn();
    const { rerender } = render(sheet(true, onClose));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(scrim());
    expect(onClose).not.toHaveBeenCalled();
    rerender(sheet(false, onClose));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('an edited sheet asks before it closes (Leave without saving?)', () => {
    const onClose = vi.fn();
    render(sheet(false, onClose));
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'After the gig' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Leave without saving?')).toBeTruthy();
  });

  // Review L7: confirm() remembers the method before the save; after a failed save a
  // method-only change must still ask before it closes.
  it('after a failed save, a method-only change still counts as edited', () => {
    const onClose = vi.fn();
    const { rerender } = render(sheet(false, onClose));
    fireEvent.click(screen.getByRole('button', { name: 'Venmo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as sent' })); // stores Venmo as the last method
    rerender(sheet(true, onClose)); // saving...
    rerender(sheet(false, onClose)); // ...and the save failed
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Leave without saving?')).toBeTruthy();
  });
});
