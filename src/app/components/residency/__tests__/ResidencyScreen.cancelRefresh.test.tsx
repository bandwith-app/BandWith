/**
 * Final simulator pass 12-18: a residency night cancelled on its page stayed in Calendar
 * search until a reload. The page now says a night changed (onChanged), and the app reloads
 * the events the calendar and its search read.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import app from '@/app/AuthenticatedApp.tsx?raw';
import type { LoadedResidency, ResidencyNightRow } from '@/lib/services/residency';

const svc = vi.hoisted(() => ({ load: vi.fn(), cancel: vi.fn() }));
const pose = vi.hoisted(() => ({ laptop: false }));
const subs = vi.hoisted(() => ({ requests: vi.fn(), list: vi.fn(), emailed: vi.fn() }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: (...a: unknown[]) => subs.requests(...a),
  listDeputies: (...a: unknown[]) => subs.list(...a),
  emailedRequests: (...a: unknown[]) => subs.emailed(...a),
  oldOffEmails: async () => new Map(),
}));
vi.mock('@/lib/services/residency', () => ({
  loadResidency: (...a: unknown[]) => svc.load(...a),
  updateResidency: vi.fn(), endResidency: vi.fn(), previewEndResidency: vi.fn(), extendResidency: vi.fn(), markNightsPaid: vi.fn(), cancelNight: (...a: unknown[]) => svc.cancel(...a),
}));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()),
  useLaptopPose: () => pose.laptop,
}));

import { ResidencyScreen } from '../ResidencyScreen';
import { TellAfterDeleteHost } from '@/app/components/band/TellAfterDelete';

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

beforeEach(() => {
  svc.load.mockReset();
  svc.cancel.mockReset();
  subs.requests.mockReset().mockResolvedValue({ data: [], error: null });
  subs.list.mockReset().mockResolvedValue({ data: [], error: null });
  subs.emailed.mockReset().mockResolvedValue(new Set());
});

// Security review of #736, M3: calling off a night reads the result of our email.
describe('cancelling a night: the subs our email did not reach', () => {
  const ivo = { id: 'd1', name: 'Ivo M.', phone: null, email: 'ivo@example.com', user_id: null };
  const onNotify = vi.fn();
  const cancelNight = async () => {
    onNotify.mockReset();
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    svc.cancel.mockResolvedValue({ error: null });
    subs.requests.mockResolvedValue({ data: [{ id: 'r1', event_id: 'n1', deputy_id: 'd1', deputy_name: 'Ivo M.', status: 'available', role: 'Bass', token: 't' }], error: null });
    subs.list.mockResolvedValue({ data: [ivo], error: null });
    render(<><ResidencyScreen seriesId="s1" isAdmin bandName="The Hudson Line" currentUserId="u-ada" names={{ 'u-ada': 'Ada' }} onClose={() => {}} onNotify={onNotify} today="2026-11-20" /><TellAfterDeleteHost /></>);
    const rows = await screen.findAllByTestId('residency-night');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Cancel this night' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /Cancel/ })).getByRole('button', { name: 'Cancel this night' }));
    await waitFor(() => expect(subs.emailed).toHaveBeenCalledWith(['r1'], new Map()));
  };

  it('not emailed: listed with the message ready', async () => {
    await cancelNight();
    expect(await screen.findByText('We didn’t email Ivo M. Tell them the gig is off.')).toBeTruthy();
    // Nothing over the sheet; the row offers Put it back (99).
    expect(onNotify).not.toHaveBeenCalled();
  });

  it('emailed: nothing to do', async () => {
    subs.emailed.mockResolvedValue(new Set(['r1']));
    await cancelNight();
    expect(screen.queryByRole('group', { name: 'Message Ivo M.' })).toBeNull();
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith('Nov 27 cancelled', expect.objectContaining({ label: 'Undo' })));
  });
});

describe('cancelling a night refreshes the calendar', () => {
  it('the page tells the app once the night is cancelled', async () => {
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    svc.cancel.mockResolvedValue({ error: null });
    const onChanged = vi.fn();
    render(<><ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={{ 'u-ada': 'Ada' }} onClose={() => {}} onChanged={onChanged} today="2026-11-20" /><TellAfterDeleteHost /></>);
    const rows = await screen.findAllByTestId('residency-night');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Cancel this night' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /Cancel/ })).getByRole('button', { name: 'Cancel this night' }));
    await waitFor(() => expect(svc.cancel).toHaveBeenCalledWith('n1'));
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it('a refused cancel changes nothing', async () => {
    svc.load.mockResolvedValue({ data: data(VARY), error: null });
    svc.cancel.mockResolvedValue({ error: new Error('nope') });
    const onChanged = vi.fn();
    render(<><ResidencyScreen seriesId="s1" isAdmin currentUserId="u-ada" names={{ 'u-ada': 'Ada' }} onClose={() => {}} onChanged={onChanged} onNotify={() => {}} today="2026-11-20" /><TellAfterDeleteHost /></>);
    const rows = await screen.findAllByTestId('residency-night');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Cancel this night' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /Cancel/ })).getByRole('button', { name: 'Cancel this night' }));
    await waitFor(() => expect(svc.cancel).toHaveBeenCalled());
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('the app reloads its events (the calendar and its search) on onChanged', () => {
    const at = app.indexOf('<ResidencyScreen');
    const props = app.slice(at, app.indexOf('/>', app.indexOf('onNotify=', at)));
    const handler = props.slice(props.indexOf('onChanged={'));
    expect(props).toContain('onChanged={');
    expect(handler.slice(0, 200)).toMatch(/refetchEvents\(\)/);
  });
});
