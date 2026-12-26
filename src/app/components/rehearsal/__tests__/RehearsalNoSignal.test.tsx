import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';

/**
 * No signal (Dec 25): what Create and Publish poll really do is said before the tap.
 * A rehearsal waits in the offline queue and the band is told once it leaves; a poll
 * can't wait there, so its button is off until the signal is back.
 */
const roster = [
  { user_id: 'u1', role: 'admin', is_active: true, profile: { full_name: 'Leo M.' } },
  { user_id: 'u2', role: 'member', is_active: true, profile: { full_name: 'Marta C.' } },
  { user_id: 'u3', role: 'member', is_active: true, profile: { full_name: 'Jonah R.' } },
];
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: roster }, bands: [], isAdmin: true }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const result = Promise.resolve({ data: null, error: null });
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? result.then.bind(result) : chain),
    apply: () => chain,
  });
  return { supabase: chain };
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  getSetlistSongIds: vi.fn(async () => ({ data: [], error: null })),
}));
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value }: { id?: string; value?: string }) => <input id={id} data-testid={id} value={value || ''} readOnly />,
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Location / studio" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
vi.mock('@/app/components/ui/SongPicker', () => ({ SongPicker: () => null }));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));

import { reportNetworkStatus } from '@/lib/offline/networkState';
import { RehearsalCreationWizard } from '../RehearsalCreationWizard';
import { RehearsalPollModal } from '../RehearsalPollModal';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => {
  act(() => reportNetworkStatus(true));
  cleanup();
  document.documentElement.removeAttribute('data-bw-wide');
});

const WAITS = 'No signal: it’s saved on this device. 3 members get a notification when you’re back online.';
const NOW = '3 members get a notification, and the rehearsal shows up in their calendar.';

describe.each([['phone', false], ['tablet and computer', true]])('no signal on a %s', (_where, wide) => {
  const start = async (ui: React.ReactElement) => {
    if (wide) document.documentElement.setAttribute('data-bw-wide', '');
    render(ui);
    await act(async () => {});
  };

  it('New rehearsal: saved here, the band is told later; with signal, now', async () => {
    await start(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} />);
    expect(screen.getByText(NOW)).toBeTruthy();
    act(() => reportNetworkStatus(false));
    expect(screen.getByText(WAITS)).toBeTruthy();
    expect(screen.queryByText(NOW)).toBeNull();
    // It can wait in the queue: the button stays on.
    expect((screen.getByRole('button', { name: 'Create rehearsal' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('Ask the band: the button waits for the signal and the line says why', async () => {
    await start(<RehearsalPollModal isOpen onClose={() => {}} bandId="band-1" adminId="u1" />);
    expect(screen.getByRole('button', { name: 'Publish poll' })).toBeTruthy();
    act(() => reportNetworkStatus(false));
    expect((screen.getByRole('button', { name: 'Waiting for signal' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('No signal: the poll can’t go out now. Keep this page open and publish it when you’re back online.')).toBeTruthy();
    expect(screen.queryByText(/get a notification to vote/)).toBeNull();
    act(() => reportNetworkStatus(true));
    expect((screen.getByRole('button', { name: 'Publish poll' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('the tablet’s preview', () => {
  it('has the hours on a line of their own, and the phone’s words for them', async () => {
    document.documentElement.setAttribute('data-bw-wide', '');
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} initialDate="2027-01-13" />);
    await act(async () => {});
    const hours = screen.getAllByText(/^\d.*[AP]M–.*[AP]M$/)[0];
    expect(hours.className).toContain('whitespace-nowrap');
    expect(hours.textContent).not.toMatch(/Jan/);
    expect(screen.queryByText(/^(Start|End)( time)?$/)).toBeNull();
    expect(screen.getAllByText('Starts').length).toBeGreaterThan(0);
  });
});
