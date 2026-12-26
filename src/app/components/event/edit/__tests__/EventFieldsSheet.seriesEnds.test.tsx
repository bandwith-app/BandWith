/**
 * Owner request Dec 15: "Edit the whole series" opens this sheet, so it
 * offers "Ends: never / on a date / after N times" too, and saves it.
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
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ bands: [], selectedBand: { id: 'b1', members: [] }, isAdmin: true }) }));

import { OverviewEditSheets } from '../OverviewEditSheets';
import { eventCardPatch, eventCardValues } from '@/lib/eventOverviewEdit';

const base = {
  id: 'ev', eventId: 'ev', band_id: 'b1', title: 'Weekly', status: 'REHEARSAL', eventType: 'rehearsal',
  date: '2099-12-01', time: '19:00', timeSet: true, location: 'Studio', price: '0', members: [], color: '',
  is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, until: '2099-12-29' },
} as any;

const open = (event = base) => {
  const api = { saveFields: vi.fn(async () => null), saveLineup: vi.fn(), saveTasks: vi.fn(), moveDateOnly: vi.fn(async () => null) };
  render(<OverviewEditSheets card="event" onClose={() => {}} event={event} kind="rehearsal" api={api as any} lineup={[]} />);
  return api;
};
const save = () => screen.getAllByRole('button', { name: 'Save' }).slice(-1)[0]!;

describe('Ends in the series edit sheet', () => {
  it('shows how the series ends, with the summary line', () => {
    open();
    expect(screen.getByTestId('series-ends')).toBeTruthy();
    expect(screen.getByTestId('ovw-ends-until')).toHaveProperty('value', '2099-12-29');
    expect(screen.getByTestId('series-summary').textContent).toMatch(/5 rehearsals/i);
  });

  it('Never: saves the series without an end', () => {
    const api = open();
    fireEvent.click(screen.getByRole('radio', { name: 'Never' }));
    fireEvent.click(save());
    const patch = (api.saveFields.mock.calls as unknown as any[][])[0][0];
    expect(patch.recurrence_rule).toMatchObject({ frequency: 'weekly', interval: 1, until: null, count: null });
  });

  it('cancelled dates are not counted in the summary', () => {
    open({ ...base, recurrence_rule: { ...base.recurrence_rule, skip_dates: ['2099-12-15'] } });
    expect(screen.getByTestId('series-summary').textContent).toMatch(/4 rehearsals/i);
  });

  it('a one-time rehearsal shows no Ends', () => {
    open({ ...base, is_recurring: false, recurrence_rule: null });
    expect(screen.queryByTestId('series-ends')).toBeNull();
  });
});

describe('eventCardPatch keeps the end it was not asked to change', () => {
  it('a title edit leaves until alone', () => {
    const v = { ...eventCardValues(base), title: 'Tuesday band' };
    const patch = eventCardPatch('rehearsal', v, base) as any;
    expect(patch.recurrence_rule).toEqual({ frequency: 'weekly', interval: 1, until: '2099-12-29' });
  });
  // Tuesdays from Dec 1, 2099: 3 months end on Monday, Mar 1, and the last Tuesday is Feb 23.
  // The end is that last date itself (defaultSeriesEnd), at any time of the day.
  it.each(['2026-12-25T10:00:00-05:00', '2026-12-25T22:00:00-05:00'])('switching a one-time rehearsal to weekly ends it on the last date within 3 months (%s)', (now) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) });
    try {
      open({ ...base, is_recurring: false, recurrence_rule: null });
      fireEvent.click(screen.getByRole('radio', { name: 'Weekly' }));
      expect(screen.getByTestId('ovw-ends-until')).toHaveProperty('value', '2100-02-23');
      expect(screen.getByTestId('series-summary').textContent).toMatch(/13 rehearsals/i);
    } finally {
      vi.useRealTimers();
    }
  });
});
