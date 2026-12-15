import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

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

const calendar = [
  { id: 1, eventId: 'e1', title: 'Weekly', status: 'REHEARSAL', eventType: 'rehearsal', date: '2026-12-09', time: '19:00', location: 'Blackbox Studios', venueName: 'Blackbox Studios', venueAddress: '48 Ingraham St' },
  { id: 2, eventId: 'e2', title: 'Old one', status: 'REHEARSAL', eventType: 'rehearsal', date: '2026-11-01', time: '19:00', location: 'Band HQ', venueName: 'Band HQ' },
  { id: 3, eventId: 'e3', title: 'Wedding', status: 'CONFIRMED', eventType: 'gig', date: '2026-12-20', time: '20:00', location: 'Glenwood Manor', venueName: 'Glenwood Manor' },
];

describe('new rehearsal, first time', () => {
  it('offers the band\'s own rehearsal places, never made-up ones', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} existingEvents={calendar as never} draft={atStep(1)} />);
    for (const fake of ['Band HQ', 'Studio A', 'Home Studio']) expect(screen.queryByRole('button', { name: fake })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Glenwood Manor' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Blackbox Studios' }));
    expect((screen.getByLabelText('place') as HTMLInputElement).value).toBe('Blackbox Studios');
    expect(screen.getByRole('button', { name: 'Not booked yet' })).toBeTruthy();
  });

  it('says why Next is off until there is a place', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(1, { location: '' })} />);
    expect(screen.getByText('Add a place to go on, or tap Not booked yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Not booked yet' }));
    expect(screen.queryByText('Add a place to go on, or tap Not booked yet.')).toBeNull();
  });

  it('the summary uses the same date and clock as the steps, and says who is told', () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} draft={atStep(2, { location: 'Blackbox Studios' })} />);
    const text = document.body.textContent || '';
    expect(text).toContain('Wed, Dec 16, 2099');
    expect(text).toContain('8 PM');
    expect(text).not.toMatch(/12\/16\/2099|20:00|22:00/);
    expect(text).toContain('3 members get a notification, and the rehearsal shows up in their calendar.');
  });
});
