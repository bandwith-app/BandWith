/**
 * Codex audit 12-17 (02 #12 = 05 #2, 05 #9): the free totals count every
 * calendar (the server's bw_band_free_slots), not only the cells the band can
 * see, and "Free" is the free day, not the price (Italian: Libero, not Gratis).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

vi.mock('@/lib/services/busyDays', () => ({
  listBusyDays: vi.fn(async () => [{ userId: 'b', day: '2026-12-15' }]),
}));
// Mon Dec 14: Alex plays with another band, so the server counts 2 of 3 free.
vi.mock('@/lib/bandAvailability', () => ({
  useBandFreeDays: vi.fn(({ enabled }: { enabled?: boolean }) =>
    enabled === false
      ? null
      : new Map([
          ['2026-12-14', { free: 2, total: 3 }],
          ['2026-12-15', { free: 2, total: 3 }],
          ['2026-12-16', { free: 1, total: 3 }],
        ]),
  ),
}));

import { WhoIsFreeSheet } from '../WhoIsFreeSheet';
import { setLocalePref as setLocale } from '@/lib/i18n';

afterEach(async () => {
  cleanup();
  await setLocale('en');
});

const members = [
  { userId: 'a', name: 'Alex Rivera', email: 'alex@example.com' },
  { userId: 'b', name: 'Bea Kim', email: 'bea@example.com' },
  { userId: 'me', name: 'Sam Ortiz', email: 'sam@example.com' },
];
const events = [{ band_id: 'b1', date: '2026-12-16', status: 'REHEARSAL', memberUserIds: ['a', 'me'] }];
const open = () =>
  render(<WhoIsFreeSheet open onClose={() => {}} bandId="b1" bandName="Hudson Line" members={members} events={events} startDay="2026-12-17" today="2026-12-15" currentUserId="me" />);

describe("Who's free: totals and wording", () => {
  it('a member busy in another calendar is not counted as free', async () => {
    open();
    await screen.findByLabelText(/Bea, Tue, Dec 15: Busy/);
    const counts = screen.getAllByTestId('who-is-free-count').map((c) => c.textContent);
    // Mon: the server's 2/3 (the grid alone says 3/3). Days the server has no row for keep the grid's count.
    expect(counts.slice(0, 4)).toEqual(['2/3', '2/3', '1/3', '3/3']);
  });

  it('Italian: a free cell and the legend say Libero, not Gratis', async () => {
    await setLocale('it');
    open();
    await waitFor(() => expect(screen.getAllByText('Libero').length).toBeGreaterThan(0));
    expect(screen.queryByText('Gratis')).toBeNull();
    expect(screen.getByLabelText('Alex, lun 14 dic: Libero')).toBeTruthy();
  });

  // Duo shot 12-17: English showed the dictionary key "Free|day" (the context
  // goes in the options, not in the key).
  it('English: a free cell, the legend and the totals row say Free, never the key', async () => {
    open();
    await screen.findByLabelText('Alex, Mon, Dec 14: Free');
    expect(screen.getAllByText('Free').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('Free|day');
  });
});
