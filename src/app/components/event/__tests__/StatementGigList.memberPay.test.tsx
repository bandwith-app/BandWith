/**
 * UX audit 12-15 (D-3 / D-7 / D-9): in My money a member sees who sent a
 * payout, one word for "not paid yet" (Owed), and can say a payout never
 * arrived ("I haven't received this", migration 254), which tells the admins.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { StatementGigList } from '../StatementSheet';
import type { StatementRow } from '@/lib/payouts';

// Mid-December 2026 on the clock: a date of another year carries its year.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 15, 12) }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const row = (over: Partial<StatementRow>): StatementRow => ({
  eventId: 'e1',
  title: 'Hoboken wedding',
  date: '2026-12-06',
  venue: null,
  fee: 200,
  paidAt: null,
  method: null,
  paidOn: null,
  note: null,
  receivedAt: null,
  ...over,
});
const money = (n: number) => `$${n}`;

describe('StatementGigList · member pay', () => {
  it('a reminder and a payment of this evening carry the day of here, not the one of Greenwich', () => {
    // The last minute of Dec 7 on this device, whatever its zone; at least one end of the day is another day in UTC.
    const late = new Date(2026, 11, 7, 23, 59).toISOString();
    const early = new Date(2026, 11, 7, 0, 1).toISOString();
    for (const at of [late, early]) {
      const { unmount } = render(
        <StatementGigList rows={[row({ eventId: 'e2' })]} today="2026-12-15" formatMoney={money} onConfirm={() => {}} onFlag={() => {}}
          notes={{ e2: { eventId: 'e2', userId: 'u1', paidBy: null, paidByName: null, flaggedAt: at, flagNote: null } }} />,
      );
      expect(screen.getByTestId('payout-flagged').textContent).toMatch(/Dec 7$/);
      unmount();
    }
  });

  it('a sent payout names who sent it', () => {
    render(
      <StatementGigList
        rows={[row({ paidAt: '2026-12-07T15:00:00Z', method: 'zelle', paidOn: '2026-12-07' })]}
        today="2026-12-15"
        formatMoney={money}
        onConfirm={() => {}}
        notes={{ e1: { eventId: 'e1', userId: 'u1', paidBy: 'mike', paidByName: 'Mike Rivera', flaggedAt: null, flagNote: null } }}
      />,
    );
    expect(screen.getByText(/Sent by Mike · Zelle/)).toBeTruthy();
  });

  it('an owed payout reads "Owed": nobody said it was sent, so the member reminds the admins', () => {
    const onFlag = vi.fn();
    render(<StatementGigList rows={[row({ eventId: 'e2' })]} today="2026-12-15" formatMoney={money} onConfirm={() => {}} notes={{}} onFlag={onFlag} />);
    expect(screen.getByText(/Owed/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /I haven’t received this/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Remind the admins/ }));
    expect(onFlag).toHaveBeenCalledWith('e2');
  });

  it('a payout marked as sent can be said not received', () => {
    const onFlag = vi.fn();
    render(<StatementGigList rows={[row({ paidAt: '2026-12-07T15:00:00Z' })]} today="2026-12-15" formatMoney={money} onConfirm={() => {}} notes={{}} onFlag={onFlag} />);
    expect(screen.queryByRole('button', { name: /^Remind the admins/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /I haven’t received this/ }));
    expect(onFlag).toHaveBeenCalledWith('e1');
  });

  it('a flagged payout says the admins were told, and the button goes', () => {
    render(
      <StatementGigList
        rows={[row({ paidAt: '2026-12-07T15:00:00Z' })]}
        today="2026-12-15"
        formatMoney={money}
        onConfirm={() => {}}
        notes={{ e1: { eventId: 'e1', userId: 'u1', paidBy: null, paidByName: null, flaggedAt: '2026-12-14T10:00:00Z', flagNote: null } }}
        onFlag={() => {}}
      />,
    );
    expect(screen.getByTestId('payout-flagged')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /I haven’t received this/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Received/ })).toBeTruthy();
  });

  it('a gig ahead, or the admin statement, has no flag button', () => {
    render(<StatementGigList rows={[row({ date: '2026-12-31' })]} today="2026-12-15" formatMoney={money} />);
    expect(screen.queryByRole('button', { name: /I haven’t received this/ })).toBeNull();
    expect(screen.getByText(/Coming up/)).toBeTruthy();
  });
});
