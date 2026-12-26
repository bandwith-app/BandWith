import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

// UX review Dec 15 (a musician opening BandWith for the first time): the new
// rehearsal wizard offered made-up places, showed the summary in other
// formats than the steps before it, kept Next off without a word and never
// said who is told.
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
const free = vi.hoisted(() => ({ days: null as Map<string, { free: number; total: number }> | null }));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => free.days,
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

const calendar = [
  { id: 1, eventId: 'e1', title: 'Weekly', status: 'REHEARSAL', eventType: 'rehearsal', date: '2026-12-09', time: '19:00', location: 'Blackbox Studios', venueName: 'Blackbox Studios', venueAddress: '48 Ingraham St' },
  { id: 2, eventId: 'e2', title: 'Old one', status: 'REHEARSAL', eventType: 'rehearsal', date: '2026-11-01', time: '19:00', location: 'Band HQ', venueName: 'Band HQ' },
  { id: 3, eventId: 'e3', title: 'Wedding', status: 'CONFIRMED', eventType: 'gig', date: '2026-12-20', time: '20:00', location: 'Glenwood Manor', venueName: 'Glenwood Manor' },
];

describe('new rehearsal, first time', () => {
  it('offers the band\'s own rehearsal places, never made-up ones', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} existingEvents={calendar as never} draft={atStep(1, { location: '' })} />);
    for (const fake of ['Band HQ', 'Studio A', 'Home Studio']) expect(screen.queryByRole('button', { name: fake })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Glenwood Manor' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Blackbox Studios' }));
    expect((screen.getByLabelText('place') as HTMLInputElement).value).toBe('Blackbox Studios');
    expect(screen.getByRole('button', { name: 'Not booked yet' })).toBeTruthy();
  });

  it('with no place yet it can be created: it says what is missing, and is saved as not booked', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} draft={atStep(1, { location: '' })} />);
    expect(screen.getByTestId('rehearsal-still-missing').textContent).toContain('Still missing: the place. You can add it later.');
    fireEvent.click(screen.getByRole('button', { name: 'Create rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect((onCreate.mock.calls[0] as unknown as [{ location: string }])[0].location).toBe('TBD');
  });

  it('a busy evening is stepped over, and the page says by what', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-16T10:00:00')); // a Monday
    const weekly = { ...calendar[0], title: 'Weekly rehearsal', date: '2026-11-10', endTime: '22:00', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } };
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} existingEvents={[weekly] as never} />);
    expect((screen.getByTestId('rehearsal-date') as HTMLInputElement).value).toBe('2026-11-18');
    expect(screen.getByTestId('rehearsal-day-why').textContent).toMatch(/^Tue, Nov 17 has Weekly rehearsal, 7\sPM–10\sPM\. This is the next day with nothing on it\.$/);
    vi.useRealTimers();
  });

  it('a day that is taken says by what, and one tap moves it to the next free one', () => {
    const wedding = { ...calendar[2], date: '2099-12-16', endTime: '23:30' };
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} existingEvents={[wedding] as never} draft={atStep(1)} />);
    expect(screen.getByTestId('rehearsal-day-taken').textContent).toContain('Wedding');
    fireEvent.click(screen.getByRole('button', { name: 'Move it to Thu, Dec 17' }));
    expect((screen.getByTestId('rehearsal-date') as HTMLInputElement).value).toBe('2099-12-17');
    expect(screen.queryByTestId('rehearsal-day-taken')).toBeNull();
  });

  it('fewer than half free: a better day of the same week, in one tap', () => {
    free.days = new Map([['2099-12-16', { free: 1, total: 3 }], ['2099-12-18', { free: 3, total: 3 }]]);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(1)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Fri, Dec 18: 3 of 3 free' }));
    expect((screen.getByTestId('rehearsal-date') as HTMLInputElement).value).toBe('2099-12-18');
    expect(screen.queryByTestId('rehearsal-better-day')).toBeNull();
    free.days = null;
  });

  it('what is picked has the arrow, what is typed the pencil, and neither changes its name', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(1)} />);
    for (const id of ['rehearsal-row-date', 'rehearsal-row-place']) expect(screen.getByTestId(id).querySelectorAll('span[aria-hidden="true"] > svg')).toHaveLength(1);
    expect(screen.getByLabelText('Name').id).toBe('rehearsal-title');
  });

  it('says the hours in the app’s clock, and who is told', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(2, { location: 'Blackbox Studios' })} />);
    const text = document.body.textContent || '';
    expect(text).toContain('8 PM');
    expect(text).not.toMatch(/12\/16\/2099|20:00|22:00/);
    expect(text).toContain('3 members get a notification, and the rehearsal shows up in their calendar.');
  });
});
