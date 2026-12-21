/**
 * Dec 21 review (case 109): while the busy days are loading or retrying, the
 * "everyone free" table must not show.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

let mode: 'fail' | 'pending' = 'pending';
vi.mock('@/lib/services/busyDays', () => ({
  listBusyDays: vi.fn(() => (mode === 'fail' ? Promise.reject(new Error('offline')) : new Promise(() => {}))),
}));

import { WhoIsFreeSheet } from '../WhoIsFreeSheet';

afterEach(cleanup);

const members = [
  { userId: 'a', name: 'Alex Rivera', email: 'alex@example.com' },
  { userId: 'me', name: 'Sam Ortiz', email: 'sam@example.com' },
];
const ui = <WhoIsFreeSheet open onClose={() => {}} bandId="b1" members={members} events={[]} startDay="2026-12-17" today="2026-12-15" currentUserId="me" />;

describe("Who's free: loading", () => {
  it('shows Loading and no Free cells while the first read is pending', () => {
    mode = 'pending';
    render(ui);
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryAllByLabelText(/: Free$/)).toHaveLength(0);
  });

  it('keeps the failure (no table) while Try again is pending', async () => {
    mode = 'fail';
    render(ui);
    await screen.findByRole('alert');
    mode = 'pending';
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});
