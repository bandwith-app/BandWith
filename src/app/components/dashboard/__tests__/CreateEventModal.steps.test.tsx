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

// Owner, Dec 15: the phone wizard keeps steps, fewer and shorter. The key
// facts first (date, time, venue, who's playing); the rest optional, folded.
const roster = [
  { id: 'bm-me', user_id: 'me', name: 'Leo M.', role: 'admin', fee: '300', initials: 'LM', instrument: 'Vocals' },
  { id: 'bm-2', user_id: 'u2', name: 'Marta C.', role: 'member', fee: '250', initials: 'MC', instrument: 'Drums' },
];
const draftAt = (step: number) => ({
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: '',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step,
    eventType: 'club',
    details: { title: '', clientName: '', date: '2099-12-01', startTime: '20:00', endTime: '23:30', venue: 'Blue Lantern' },
    selectedMembers: ['bm-me', 'bm-2'],
    memberFees: { 'bm-me': '300', 'bm-2': '250' },
  },
});
afterEach(() => cleanup());

describe('the phone gig wizard', () => {
  it('has two steps, and the first is when & where only', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();
    expect(screen.getByText('Event date')).toBeTruthy();
    expect(screen.getByText('Venue / location')).toBeTruthy();
    expect(screen.queryByText('Event type')).toBeNull();
    expect(screen.queryByText('Musicians · 2 of 2')).toBeNull();
  });

  it('the second is who’s playing; name, fees and extras are optional and folded', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(1) as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByText('Step 2 of 2')).toBeTruthy();
    expect(screen.getByText('Musicians · 2 of 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Customize' }).getAttribute('aria-expanded')).toBe('false');
    for (const title of [/Name, client & type/, /^Fees/, /Setlist & songs/, /Logistics, guests & setting/, /Tasks & band notes/]) {
      expect(screen.getByRole('button', { name: title }).getAttribute('aria-expanded')).toBe('false');
    }
    expect(screen.queryByPlaceholderText('e.g. Sarah Miller or Brooklyn Bowl')).toBeNull();
    expect(screen.getByText('Create gig')).toBeTruthy();
  });

  it('a draft from the three-step wizard opens on the last step', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(2) as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByText('Step 2 of 2')).toBeTruthy();
    expect(screen.getByText('Create gig')).toBeTruthy();
  });
});
