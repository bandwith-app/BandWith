import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

// Owner request Dec 15: a repeating rehearsal says when it ends: never, on a
// date, or after N times. A new series ends after 3 months; one saved
// without an end keeps none. The line under it says what it makes.
const members = [
  { user_id: 'u-1', role: 'admin', profile: { full_name: 'Leo Marsh' } },
  { user_id: 'u-2', role: 'member', profile: { full_name: 'Marta Cruz' } },
  { user_id: 'u-3', role: 'member', profile: { full_name: 'Jonah Reyes' } },
];
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members }, bands: [], isAdmin: true }),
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
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
    <input aria-label="place" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useBandFreeSlots: () => [],
}));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: vi.fn(),
  deleteEventDraft: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { RehearsalCreationWizard } from '../RehearsalCreationWizard';

afterEach(cleanup);

const atStep = (step: number, data: Record<string, unknown> = {}) =>
  ({ id: 'draft-1', userId: 'u-1', bandId: 'band-1', eventType: 'rehearsal', state: { step, data: { date: '2099-12-16', time: '20:00', ...data }, endTime: '22:00', dated: true } }) as never;

const ends = () => screen.getByRole('radiogroup', { name: 'Ends' });
/** The row that says it, opened. */
const repeats = () => fireEvent.click(screen.getByRole('button', { name: /^Repeats/ }));
const summary = () => screen.getByTestId('series-summary').textContent || '';

describe('a repeating rehearsal says when it ends', () => {
  it('one time: no Ends', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(1, { location: 'Blackbox Studios' })} />);
    expect(screen.queryByRole('radiogroup', { name: 'Ends' })).toBeNull();
  });

  it('a new weekly series ends after 3 months, and the line counts the dates', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(1, { location: 'Blackbox Studios', date: '2026-12-22' })} />);
    repeats();
    fireEvent.click(screen.getByRole('button', { name: 'Weekly' }));
    expect(screen.getByRole('radio', { name: 'On a date' }).getAttribute('aria-checked')).toBe('true');
    expect(summary()).toMatch(/^13 rehearsals · EVERY TUESDAY · Dec 22 – Mar 16$/);
    // The row, the date and the line below say the same last day.
    expect(screen.getByRole('button', { name: /^Repeats/ }).textContent).toContain('Weekly · Until Tue, Mar 16');
    expect((screen.getByTestId('series-ends-until') as HTMLInputElement).value).toBe('2027-03-16');
  });

  it('after N times, or never', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(1, { location: 'Blackbox Studios', date: '2026-12-22', recurrence: 'weekly' })} />);
    repeats();
    fireEvent.click(screen.getByRole('radio', { name: 'After…' }));
    fireEvent.change(screen.getByLabelText('How many times'), { target: { value: '6' } });
    expect(summary()).toMatch(/^6 rehearsals · EVERY TUESDAY · Dec 22 – Jan 26$/);
    fireEvent.click(within(ends()).getByRole('radio', { name: 'Never' }));
    expect(summary()).toBe('EVERY TUESDAY · No end date');
  });

  it('a series saved without an end keeps none when edited', async () => {
    const onCreate = vi.fn(async () => true);
    const series = { id: 1, eventId: 'ev-1', title: 'Studio night', status: 'confirmed', date: '2099-12-03', time: '19:00', endTime: '22:00', location: 'Studio 4', price: '0', eventType: 'rehearsal', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} editingEvent={series as any} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Save rehearsal' })[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate.mock.calls[0] as any[])[0]).seriesEnd).toEqual({ mode: 'never' });
  });

  it('a series with an end keeps it when edited', async () => {
    const onCreate = vi.fn(async () => true);
    const series = { id: 1, eventId: 'ev-1', title: 'Studio night', status: 'confirmed', date: '2099-12-03', time: '19:00', endTime: '22:00', location: 'Studio 4', price: '0', eventType: 'rehearsal', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1, until: '2100-02-25' } };
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} editingEvent={series as any} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Save rehearsal' })[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate.mock.calls[0] as any[])[0]).seriesEnd).toEqual({ mode: 'on', until: '2100-02-25' });
  });
});
