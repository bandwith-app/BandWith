/**
 * Dec 20 feedback 107: residency Edit all and Extend ask before a new value
 * is lost (tap outside, X, Back); untouched they just close.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup, act } from '@testing-library/react';
import type { LoadedResidency, ResidencyNightRow } from '@/lib/services/residency';

const svc = {
  loadResidency: vi.fn(),
  updateResidency: vi.fn(),
  endResidency: vi.fn(),
  previewEndResidency: vi.fn(),
  extendResidency: vi.fn(),
  markNightsPaid: vi.fn(),
  cancelNight: vi.fn(),
};
vi.mock('@/lib/services/residency', () => ({
  loadResidency: (...a: unknown[]) => svc.loadResidency(...a),
  updateResidency: (...a: unknown[]) => svc.updateResidency(...a),
  endResidency: (...a: unknown[]) => svc.endResidency(...a),
  previewEndResidency: (...a: unknown[]) => svc.previewEndResidency(...a),
  extendResidency: (...a: unknown[]) => svc.extendResidency(...a),
  markNightsPaid: (...a: unknown[]) => svc.markNightsPaid(...a),
  cancelNight: (...a: unknown[]) => svc.cancelNight(...a),
}));
vi.mock('@/app/components/ui/DatePicker', () => ({
  DatePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: ({ id, value, onChange }: { id?: string; value?: string; onChange: (v: string) => void }) => (
    <input data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { ResidencyScreen } from '../ResidencyScreen';

const night = (id: string, date: string, over: Partial<ResidencyNightRow> = {}): ResidencyNightRow => ({
  id,
  date,
  start_time: '21:00:00',
  end_time: '23:30:00',
  status: 'confirmed',
  title: 'Blue Note',
  venue_name: 'Blue Note',
  setlist_id: null,
  lineup: [
    { user_id: 'u-ada', status: 'confirmed', role: 'Vocals' },
    { user_id: 'u-leo', status: 'confirmed', role: 'Drums' },
  ],
  deputies_for: [],
  fee: 800,
  paid: false,
  ...over,
});

// Every Fri & Sat at the Blue Note: Dec 19 (Sat) → Jan 2.
const adminData = (): LoadedResidency => ({
  series: {
    id: 's1',
    band_id: 'b1',
    title: 'Blue Note',
    venue_name: 'Blue Note',
    venue_address: null,
    venue_city: 'New York',
    weekdays: [5, 6],
    start_time: '21:00:00',
    end_time: '23:30:00',
    start_date: '2026-12-19',
    end_date: '2027-01-02',
    currency: 'USD',
    notes: null,
    status: 'active',
    ended_at: null,
    created_by: 'u-ada',
    created_at: '2026-12-15T12:00:00Z',
    updated_at: '2026-12-15T12:00:00Z',
  } as LoadedResidency['series'],
  members: [
    { series_id: 's1', user_id: 'u-ada', role: 'Vocals' },
    { series_id: 's1', user_id: 'u-leo', role: 'Drums' },
  ] as LoadedResidency['members'],
  fees: { series_id: 's1', night_fee: 800, fees: [{ user_id: 'u-ada', fee: 0 }, { user_id: 'u-leo', fee: 200 }] },
  nights: [
    night('n1', '2026-12-19', { setlist_id: 'sl1' }),
    night('n2', '2026-12-25', { lineup: [{ user_id: 'u-ada', status: 'confirmed', role: null }, { user_id: 'u-leo', status: 'declined', role: null }] }),
    night('n3', '2026-12-26', { lineup: [{ user_id: 'u-ada', status: 'confirmed', role: null }, { user_id: 'u-leo', status: 'declined', role: null }], deputies_for: ['u-leo'] }),
    night('n4', '2027-01-01', { status: 'cancelled' }),
    night('n5', '2027-01-02'),
  ],
  time_zone: 'America/New_York',
  defaults_key: 'd1',
});

const names = { 'u-ada': 'Ada Admin', 'u-leo': 'Leo Drums' };
import { handleBackFromStack } from '@/lib/backStack';

const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;
const sheetOpen = (title: string) => !!screen.queryByRole('dialog', { name: title });

describe('residency sheets: leaving (107)', () => {
  beforeEach(() => {
    Object.values(svc).forEach((f) => f.mockReset());
    svc.loadResidency.mockResolvedValue({ data: adminData(), error: null });
  });
  afterEach(cleanup);

  it('Edit all untouched: a tap outside closes at once', async () => {
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.click(scrim());
    await waitFor(() => expect(sheetOpen('Edit all upcoming nights')).toBe(false));
  });

  it('Edit all with a new fee: a tap outside asks; Keep editing keeps it, Discard closes', async () => {
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-15" />);
    fireEvent.click(await screen.findByText('Edit all upcoming nights'));
    fireEvent.change(screen.getByLabelText('The venue pays per night'), { target: { value: '900' } });
    fireEvent.click(scrim());
    let q = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).toBeNull());
    expect((screen.getByLabelText('The venue pays per night') as HTMLInputElement).value).toBe('900');
    act(() => {
      handleBackFromStack();
    });
    q = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(sheetOpen('Edit all upcoming nights')).toBe(false));
  });

  it('Extend with a new count: X asks first', async () => {
    render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={names} onClose={() => {}} today="2026-12-21" />);
    fireEvent.click(within(await screen.findByTestId('residency-ends-soon')).getByRole('button', { name: 'Extend' }));
    fireEvent.change(screen.getByLabelText('Number of nights'), { target: { value: '2' } });
    const sheet = screen.getByRole('dialog', { name: 'Extend the residency' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('dialog', { name: 'Leave without saving?' })).toBeTruthy();
    expect(sheetOpen('Extend the residency')).toBe(true);
  });
});
