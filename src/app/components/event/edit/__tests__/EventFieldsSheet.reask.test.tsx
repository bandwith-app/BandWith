/**
 * Owner 12-16: a confirmed event's new date asks the musicians again (258,
 * server-side). The sheet says so before Save, so the admin isn't surprised.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (d: string) => void }) => (
    <input id={id} data-testid={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));

import { OverviewEditSheets } from '../OverviewEditSheets';

const gig = {
  id: 'ev', eventId: 'ev', band_id: 'b1', title: 'Harbor Lights', status: 'CONFIRMED', eventType: 'gig',
  date: '2099-06-12', time: '21:00', timeSet: true, location: 'Harbor Lights Bar, Hoboken', price: '3000', members: [], color: '',
} as any;

const open = (event = gig, kind: 'gig' | 'rehearsal' = 'gig') => {
  const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(), saveTasks: vi.fn() };
  render(<OverviewEditSheets card="event" onClose={() => {}} event={event} kind={kind} api={api as any} lineup={[]} tasks={[]} />);
  return api;
};
const note = () => screen.queryByText(/asked again/i);

describe('a new date or start time: the sheet says the lineup is asked again', () => {
  it('nothing changed: no line', () => {
    open();
    expect(note()).toBeNull();
  });

  it('a new day: everyone who said yes is asked again for the new date', () => {
    open();
    fireEvent.change(screen.getByTestId('ovw-date'), { target: { value: '2099-06-19' } });
    expect(note()?.textContent).toBe('Everyone who said yes will be asked again for the new date.');
  });

  it('a new start time: for the new time', () => {
    open();
    fireEvent.change(screen.getByTestId('ovw-start'), { target: { value: '20:30' } });
    expect(note()?.textContent).toBe('Everyone who said yes will be asked again for the new time.');
  });

  it('the end time alone: no line', () => {
    open();
    fireEvent.change(screen.getByTestId('ovw-end'), { target: { value: '23:59' } });
    expect(note()).toBeNull();
  });

  it('a personal gig has no lineup to ask', () => {
    open({ ...gig, band_id: undefined });
    fireEvent.change(screen.getByTestId('ovw-date'), { target: { value: '2099-06-19' } });
    expect(note()).toBeNull();
  });
});
