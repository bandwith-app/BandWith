/** A residency on two columns: the right side never says there are no nights beside a list that shows some. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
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
// Two columns side by side (bw/StartPage.tsx).
vi.mock('@/lib/deviceRegions', async (orig) => ({ ...(await orig<typeof import('@/lib/deviceRegions')>()), useRailLayout: () => ({ rail: false, twoPane: true, wide: true, navDock: 'left', railEdge: 'right' }) }));
const carry = vi.hoisted(() => vi.fn(async (_series: string, _nights: string[], _today: string) => true));
vi.mock('@/lib/services/nightsNeeds', () => ({ carryNightsNeeds: carry }));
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

afterEach(cleanup);

it('every night ahead called off: the list shows them, and the right side does not deny them', async () => {
  svc.loadResidency.mockResolvedValue({
    error: null,
    data: {
      series: { id: 's1', band_id: 'b1', title: 'Blue Note', venue_name: 'Blue Note', weekdays: [5], start_time: '21:00:00', end_time: '23:30:00', start_date: '2026-12-19', end_date: '2027-01-02', currency: 'USD' },
      nights: [night('n1', '2026-12-19', { status: 'cancelled' })],
      names: {},
    },
  });
  render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={{}} onClose={() => {}} today="2026-12-01" resting />);
  const right = await screen.findByTestId('residency-start');
  expect(right.textContent).toContain('Blue Note');
  expect(right.textContent).not.toContain('No upcoming nights.');
});
