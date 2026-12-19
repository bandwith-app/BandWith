/**
 * Simulator gate 12-18 on a residency's page:
 * #1 Duo laptop: the Display stayed blank under the title, every line on the Deck. The summary
 *    and the actions now sit on the Display (the hub fold, like gig detail), the nights below.
 * #3 the header showed the series' default "9 PM – 11:30 PM" while the nights start at
 *    different times: it now says the times vary, and each night shows its own.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import type { LoadedResidency, ResidencyNightRow } from '@/lib/services/residency';

const svc = vi.hoisted(() => ({ load: vi.fn() }));
const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/lib/services/residency', () => ({
  loadResidency: (...a: unknown[]) => svc.load(...a),
  updateResidency: vi.fn(), endResidency: vi.fn(), previewEndResidency: vi.fn(), extendResidency: vi.fn(), markNightsPaid: vi.fn(), cancelNight: vi.fn(),
}));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()),
  useLaptopPose: () => pose.laptop,
}));

import { ResidencyScreen } from '../ResidencyScreen';

const night = (id: string, date: string, start = '21:00:00', end = '23:30:00'): ResidencyNightRow => ({
  id, date, start_time: start, end_time: end, status: 'confirmed', title: 'Harbor Lights', venue_name: 'Harbor Lights Bar', setlist_id: null,
  lineup: [{ user_id: 'u-ada', status: 'confirmed', role: null }], deputies_for: [], fee: 900, paid: false,
});
const data = (nights: ResidencyNightRow[]): LoadedResidency => ({
  series: {
    id: 's1', band_id: 'b1', title: 'Harbor Lights', venue_name: 'Harbor Lights Bar', venue_address: null, venue_city: 'New York',
    weekdays: [5, 6], start_time: '21:00:00', end_time: '23:30:00', start_date: '2026-11-27', end_date: '2026-12-05',
    currency: 'USD', notes: null, status: 'active', ended_at: null, created_by: 'u-ada', created_at: '', updated_at: '',
  } as LoadedResidency['series'],
  members: [{ series_id: 's1', user_id: 'u-ada', role: null }] as LoadedResidency['members'],
  fees: { series_id: 's1', night_fee: 900, fees: [{ user_id: 'u-ada', fee: 0 }] },
  nights, time_zone: 'America/New_York', defaults_key: 'd1',
});
const VARY = [night('n1', '2026-11-27'), night('n2', '2026-11-28', '20:00:00', '22:30:00'), night('n3', '2026-12-04', '22:30:00', '01:00:00')];
const open = () => render(<ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={{ 'u-ada': 'Ada' }} onClose={() => {}} today="2026-11-20" />);

beforeEach(() => {
  svc.load.mockReset();
  pose.laptop = false;
});

describe('residency page: the times as the nights have them (#3)', () => {
  it('nights at different times: "Times vary" in the header, each night with its own time', async () => {
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    open();
    const summary = await screen.findByTestId('residency-summary');
    expect(summary.textContent).toContain('Times vary');
    expect(summary.textContent).not.toContain('9 PM – 11:30 PM');
    const rows = screen.getAllByTestId('residency-night');
    expect(rows[0].textContent).toContain('9 PM – 11:30 PM');
    expect(rows[1].textContent).toContain('8 PM – 10:30 PM');
    // Kept whole: on a closed Duo "9 PM – / 11:30 PM" broke in the middle.
    const time = within(rows[0]).getByTestId('residency-night-time');
    expect(time.className).toContain('whitespace-nowrap');
    expect(time.textContent).toContain('9 PM – 11:30 PM');
  });

  it('every night at the default: the one time in the header, none repeated on the rows', async () => {
    svc.load.mockResolvedValue({ data: data([night('n1', '2026-11-27'), night('n2', '2026-11-28')]), error: null });
    open();
    expect((await screen.findByTestId('residency-summary')).textContent).toContain('9 PM – 11:30 PM');
    expect(screen.getAllByTestId('residency-night')[0].textContent).not.toContain('PM');
  });
});

describe('residency page on a Duo in laptop pose (#1)', () => {
  it('the summary and the actions sit on the Display (hub fold), the nights on the Deck', async () => {
    pose.laptop = true;
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    open();
    const summary = await screen.findByTestId('residency-summary');
    const header = screen.getByTestId('residency-screen').querySelector(':scope > header')!;
    const fold = header.querySelector('.bw-hub-fold')!;
    expect(fold).toBeTruthy();
    expect(fold.contains(summary)).toBe(true);
    expect(within(fold as HTMLElement).getByText('Edit all upcoming nights')).toBeTruthy();
    expect(header.querySelectorAll('[data-testid="residency-night"]')).toHaveLength(0);
  });

  it('elsewhere the summary scrolls with the page, not pinned in the header', async () => {
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    open();
    const summary = await screen.findByTestId('residency-summary');
    const header = screen.getByTestId('residency-screen').querySelector(':scope > header')!;
    expect(header.contains(summary)).toBe(false);
  });
});

// Codex 12-18 F6: a lineup that couldn't be read made an active residency look empty. The load is
// now an error, and the page offers to read it again.
describe('residency page: a load that fails offers a retry', () => {
  it('shows the error and Try again; tapping it reads the residency again', async () => {
    svc.load.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('residency-summary')).toBeTruthy();
    expect(svc.load).toHaveBeenCalledTimes(2);
  });
});
