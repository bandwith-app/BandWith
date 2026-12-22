/**
 * Dec 20 feedback 109: busy days that could not be read showed the whole
 * band free. Now: "Couldn’t load who’s free" with Try again, and no table.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

let fail = true;
vi.mock('@/lib/services/busyDays', () => ({
  listBusyDays: vi.fn(async () => {
    if (fail) throw new Error('offline');
    return [];
  }),
}));

import { WhoIsFreeSheet } from '../WhoIsFreeSheet';

afterEach(cleanup);

const members = [
  { userId: 'a', name: 'Alex Rivera', email: 'alex@example.com' },
  { userId: 'me', name: 'Sam Ortiz', email: 'sam@example.com' },
];

describe("Who's free: the busy days not read", () => {
  it('says so with Try again and shows no table; Try again reads them', async () => {
    fail = true;
    render(<WhoIsFreeSheet open onClose={() => {}} bandId="b1" members={members} events={[]} startDay="2026-12-17" today="2026-12-15" currentUserId="me" />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load who’s free');
    expect(screen.queryByRole('table')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
