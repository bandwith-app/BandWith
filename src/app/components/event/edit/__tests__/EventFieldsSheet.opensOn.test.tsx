/** Eighth walk A2: an empty time opens near where it is likely, and nothing is saved without a tap. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, opensOn }: { id?: string; value?: string; opensOn?: string }) => <input readOnly data-testid={id} value={value || ''} data-opens={opensOn || ''} />,
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));

import { OverviewEditSheets } from '../OverviewEditSheets';

const gig = {
  id: 'ev', eventId: 'ev', band_id: 'b1', title: 'Harbor Lights', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-12', time: '20:00', endTime: '23:30', timeSet: true, location: 'Harbor Lights Bar, Hoboken', price: '3000', members: [], color: '',
} as any;
const opens = (id: string) => screen.getByTestId(id).getAttribute('data-opens');

afterEach(cleanup);

describe('the times of a gig, not written yet', () => {
  it('open where each is likely', () => {
    const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(), saveTasks: vi.fn() };
    render(<OverviewEditSheets card="event" onClose={() => {}} event={gig} kind="gig" api={api as any} lineup={[]} venueTimes={{ save: vi.fn(async () => true) }} />);
    expect(opens('ovw-loadin')).toBe('17:00');
    expect(opens('ovw-soundcheck')).toBe('18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Doors' }));
    fireEvent.click(screen.getByRole('button', { name: 'Curfew' }));
    expect(opens('ovw-doors')).toBe('19:00');
    expect(opens('ovw-curfew')).toBe('23:30');
    expect((screen.getByTestId('ovw-curfew') as HTMLInputElement).value).toBe('');
  });
});
