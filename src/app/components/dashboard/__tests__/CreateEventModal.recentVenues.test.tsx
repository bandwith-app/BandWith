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
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: vi.fn(async () => [
    { name: 'Blue Note', address: '131 W 3rd St', city: 'New York', country: 'United States' },
    { name: 'Brooklyn Bowl', city: 'Brooklyn' },
  ]),
}));
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

import { CreateEventModal } from '../CreateEventModal';

// Venue chips (owner, Dec 15): the hardcoded "Main Stage" / "Private Venue"
// chips were made-up venues. Step 2 offers TBD plus the band's own recent
// venues, and a chip fills the venue's address and city too.
const roster = [
  { id: 'bm-me', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '300', initials: 'LM', instrument: 'Vocals' },
  { id: 'bm-2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '250', initials: 'MC', instrument: 'Drums' },
  { id: 'bm-3', user_id: 'u3', name: 'Jonah R.', role: 'member', fee: '250', initials: 'JR', instrument: 'Bass' },
];
const draftAt = (step: number, state: Record<string, unknown> = {}) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step,
    eventType: 'gig',
    details: { title: '', clientName: '', date: '2099-12-01', startTime: '21:00', endTime: '23:30', venue: 'Blue Lantern' },
    titleManuallyEdited: false,
    selectedMembers: ['bm-me'],
    memberFees: { 'bm-me': '300' },
    ...state,
  },
});

afterEach(() => cleanup());


describe('venue chips under Place', () => {
  it('offers TBD and the band\u2019s recent venues, never made-up ones', async () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(0, { details: { title: '', clientName: '', date: '2099-12-01', startTime: '21:00', endTime: '23:30', venue: '' } }) as any} currentUserId="me" bandMembers={roster} />);
    const group = await screen.findByRole('group', { name: 'Recent venues' });
    await waitFor(() => expect(group.textContent).toContain('Blue Note'));
    expect(group.textContent).toContain('Brooklyn Bowl');
    expect(group.textContent).toContain('TBD');
    expect(screen.queryByRole('button', { name: /Main Stage/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Private Venue/ })).toBeNull();
  });

  it('a recent venue fills its address and city', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(0, { details: { title: '', clientName: '', date: '2099-12-01', startTime: '21:00', endTime: '23:30', venue: '' } }) as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(await screen.findByRole('button', { name: /Blue Note/ }));
    // Picked: the place is in its row, with its address, and the chips step aside.
    expect(screen.queryByRole('group', { name: 'Recent venues' })).toBeNull();
    expect(screen.getByTestId('gig-row-place').textContent).toContain('131 W 3rd St, New York');
    fireEvent.click(await screen.findByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const details = ((onCreate.mock.calls[0] as unknown[])[0] as any).details;
    expect(details.venue).toBe('Blue Note');
    expect(details.address).toBe('131 W 3rd St');
    expect(details.city).toBe('New York');
    expect(details.title).toBe('Gig at Blue Note');
  });
});
