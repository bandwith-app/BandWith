import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

const band = vi.hoisted(() => ({ isAdmin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Testcento' }, bands: [], isAdmin: band.isAdmin }),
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
vi.mock('@/lib/services/songs', async (orig) => ({
  setlistOrder: (await orig<typeof import('@/lib/services/songs')>()).setlistOrder,
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/eventTasks', () => ({ listEventTasks: vi.fn(async () => ({ data: [], error: null })) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(() => new Promise(() => {})),
}));

// The shared setup mocks ResizeObserver with an arrow function, which
// vitest 4 cannot call with `new`.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const drafts = vi.hoisted(() => ({ save: vi.fn(), del: vi.fn() }));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

import { CreateEventModal } from '../CreateEventModal';

// Owner, Dec 15 ("Salvali davvero"): Estimated guests and Performance duration
// are saved (247). The duration starts from the start/end times, follows them
// until it is set by hand, and says so when it is longer than the evening.
const roster = [
  { id: 'bm-me', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '300', initials: 'LM', instrument: 'Vocals' },
  { id: 'bm-2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '250', initials: 'MC', instrument: 'Drums' },
];
const review = (details: Record<string, unknown> = {}) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step: 2,
    eventType: 'club',
    details: { title: 'Blue Lantern Night', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Blue Lantern', ...details },
    titleManuallyEdited: true,
    selectedMembers: ['bm-me'],
    memberFees: { 'bm-me': '300' },
  },
});
const openLogistics = () => fireEvent.click(screen.getByRole('button', { name: /^Kind of gig/ }));
const openForBand = () => fireEvent.click(screen.getByRole('button', { name: /^For the band/ }));
const minutes = () => screen.getByTestId('set-minutes') as HTMLInputElement;
const guests = () => screen.getByLabelText('Estimated guests') as HTMLInputElement;
const savedAll = (onCreate: ReturnType<typeof vi.fn>) => (onCreate.mock.calls[0] as unknown[])[0] as any;
const saved = (onCreate: ReturnType<typeof vi.fn>) => ((onCreate.mock.calls[0] as unknown[])[0] as any).details;

afterEach(() => cleanup());

describe('how long the band plays, in New gig', () => {
  const start = (details?: Record<string, unknown>, state: Record<string, unknown> = {}) => {
    const d = review(details);
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={{ ...d, state: { ...d.state, ...state } } as any} currentUserId="me" bandMembers={roster} />);
    return onCreate;
  };
  it('nobody wrote it: nothing is saved, and the evening is not taken for it', async () => {
    const onCreate = start();
    openForBand();
    expect(minutes().value).toBe('');
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(savedAll(onCreate).forBand).toMatchObject({ sets: 0, minutes: '', dress: '', meal: '' });
  });

  it('sets and minutes of each are saved with the guests, and too much gets a hint', async () => {
    const onCreate = start();
    openLogistics();
    fireEvent.change(guests(), { target: { value: '120' } });
    openForBand();
    fireEvent.click(screen.getByRole('button', { name: '2 sets' }));
    fireEvent.change(minutes(), { target: { value: '120' } });
    expect(screen.getByText('Longer than the time from start to end (3 h 30 min).')).toBeTruthy();
    fireEvent.change(minutes(), { target: { value: '45' } });
    expect(screen.queryByText(/Longer than the time/)).toBeNull();
    expect(screen.getByText('1 h 30 min in all')).toBeTruthy();
    // Folded, the row says it.
    expect(screen.getByRole('button', { name: /^For the band/ }).textContent).toContain('2 sets · 45 min each');
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(saved(onCreate).guests).toBe(120);
    expect(savedAll(onCreate).forBand).toMatchObject({ sets: 2, minutes: '45' });
  });

  it('a draft from before keeps its length and its notes', () => {
    start({ duration: 90 }, { durationManual: true, notes: 'Side door' });
    openForBand();
    expect(minutes().value).toBe('90');
    expect((screen.getByLabelText('Notes for the band') as HTMLTextAreaElement).value).toBe('Side door');
  });
});

describe('editing a gig', () => {
  const gig = { id: 3, eventId: 'evt-3', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club', date: '2099-11-13', time: '21:00', endTime: '23:30', location: 'Aurora Rooftop', price: '1200' };

  it('loads the saved guests and duration', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} editingEvent={{ ...gig, guests: 80, performanceMinutes: 75 }} currentUserId="me" bandMembers={roster} />);
    for (const section of ['Event basics & client', 'Band & compensation']) fireEvent.click(screen.getByText(section));
    expect((screen.getByLabelText('Guests') as HTMLInputElement).value).toBe('80');
    expect((screen.getByLabelText('Duration') as HTMLInputElement).value).toBe('75');
  });

  it('without a saved duration, shows start to end', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} editingEvent={gig} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByText('Band & compensation'));
    expect((screen.getByLabelText('Duration') as HTMLInputElement).value).toBe('150');
  });
});
