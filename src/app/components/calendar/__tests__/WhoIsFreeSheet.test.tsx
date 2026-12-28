/**
 * Owner L3 (Dec 15): "who is free when", band members × one week.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';

const calls: Array<[string, string, string[] | undefined]> = [];
vi.mock('@/lib/services/busyDays', () => ({
  listBusyDays: vi.fn(async (from: string, to: string, ids?: string[]) => {
    calls.push([from, to, ids]);
    return [{ userId: 'b', day: '2026-12-15' }];
  }),
}));

import { WhoIsFreeSheet } from '../WhoIsFreeSheet';

afterEach(() => {
  cleanup();
  calls.length = 0;
});

const members = [
  { userId: 'a', name: 'Alex Rivera', email: 'alex@example.com' },
  { userId: 'b', name: 'Bea Kim', email: 'bea@example.com' },
  { userId: 'me', name: 'Sam Ortiz', email: 'sam@example.com' },
];
const events = [{ band_id: 'b1', date: '2026-12-16', status: 'REHEARSAL', memberUserIds: ['a', 'me'] }];

const open = () =>
  render(
    <WhoIsFreeSheet open onClose={() => {}} bandId="b1" bandName="Hudson Line" members={members} events={events} startDay="2026-12-17" today="2026-12-15" currentUserId="me" />,
  );

describe("Who's free", () => {
  it('one row per member (you first), a column per day of the week', async () => {
    open();
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    // header + 3 members + free counts
    expect(rows).toHaveLength(5);
    expect(within(rows[1]).getByRole('rowheader').textContent).toContain('You');
    expect(within(rows[0]).getAllByRole('columnheader')).toHaveLength(8);
    await waitFor(() => expect(calls[0]).toEqual(['2026-12-14', '2026-12-20', ['a', 'b', 'me']]));
  });

  it('shows a marked day as busy and the band\'s rehearsal, with the free count per day', async () => {
    open();
    await screen.findByLabelText(/Bea, Tue, Dec 15: Busy/);
    expect(screen.getByLabelText(/Alex, Wed, Dec 16: Rehearsal/)).toBeTruthy();
    expect(screen.getByLabelText(/You, Wed, Dec 16: Rehearsal/)).toBeTruthy();
    expect(screen.getByLabelText(/Alex, Tue, Dec 15: Free/)).toBeTruthy();
    const counts = screen.getAllByTestId('who-is-free-count').map((c) => c.textContent);
    expect(counts.slice(0, 3)).toEqual(['3/3', '2/3', '1/3']);
  });

  it('Next week loads the following week', async () => {
    open();
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(calls[1]?.slice(0, 2)).toEqual(['2026-12-21', '2026-12-27']));
  });
});

describe("Who's free: said in words", () => {
  const show = (over: Partial<React.ComponentProps<typeof WhoIsFreeSheet>>) =>
    render(<WhoIsFreeSheet open onClose={() => {}} bandId="b1" members={members} events={[]} startDay="2026-12-17" today="2026-12-15" currentUserId="me" {...over} />);

  it('says what it is for: an admin plans from a day, a member only looks', async () => {
    show({ onCreate: vi.fn() });
    expect(await screen.findByText('Tap a day to plan a rehearsal or a gig.')).toBeTruthy();
    cleanup();
    show({});
    expect(await screen.findByText('See when everyone is free.')).toBeTruthy();
    expect(screen.queryByText(/Tap a day/)).toBeNull();
  });

  it('names, not initials; two with the same first name are told apart', async () => {
    show({ members: [{ userId: 'me', name: 'Sam Ortiz' }, { userId: 'a', name: 'Alex Rivera' }, { userId: 'c', name: 'Alex Kim' }, { userId: 'b', name: 'Bea Kim' }] });
    const names = (await screen.findAllByRole('rowheader')).map((h) => h.textContent);
    expect(names).toEqual(expect.arrayContaining(['You', 'Alex R.', 'Alex K.', 'Bea']));
  });
});

describe("Who's free: a day tapped (Dec 20 feedback 110)", () => {
  it('a day opens what can be done on it: the free count, the bands, a new rehearsal or gig there', async () => {
    const onCreate = vi.fn();
    const onPickBand = vi.fn();
    const onClose = vi.fn();
    render(
      <WhoIsFreeSheet
        open
        onClose={onClose}
        bandId="b1"
        bandName="Hudson Line"
        members={members}
        events={events}
        startDay="2026-12-17"
        today="2026-12-15"
        currentUserId="me"
        bandChoices={[{ id: 'b1', name: 'Hudson Line' }, { id: 'b2', name: 'Brooklyn Brass' }]}
        onPickBand={onPickBand}
        onCreate={onCreate}
      />,
    );
    await waitFor(() => expect(calls).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: /^Thu, Dec 17/ }));
    const day = await screen.findByTestId('who-is-free-day');
    expect(day.textContent).toContain('Thu, Dec 17 · 3 free');
    fireEvent.click(within(day).getByRole('button', { name: 'Brooklyn Brass' }));
    expect(onPickBand).toHaveBeenCalledWith('b2');
    fireEvent.click(within(day).getByRole('button', { name: 'New rehearsal' }));
    expect(onClose).toHaveBeenCalled();
    expect(onCreate).toHaveBeenCalledWith('rehearsal', '2026-12-17', 'b1');
  });
});
