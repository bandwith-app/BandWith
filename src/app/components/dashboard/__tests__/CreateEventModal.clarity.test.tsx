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
import { gigNextStepText } from '@/lib/gigNextStep';

// Gig wizard clarity (owner, Dec 15): no fields that are never saved, a title
// from the venue instead of "New gig", what happens next before Create gig,
// plain words on step 1, date and times before the venue.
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

describe('gigNextStepText', () => {
  const t = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));
  it('says who is asked and the fee rule', () => {
    expect(gigNextStepText(t, { others: [], feeTbd: false, isAdmin: true })).toBe(
      'Only you are on the lineup. Add musicians now or later from the gig.',
    );
    expect(gigNextStepText(t, { others: ['Marta C.'], feeTbd: false, isAdmin: true })).toBe(
      "Marta C. gets a notification and says if they’re in. Each musician sees only their own fee.",
    );
    expect(gigNextStepText(t, { others: ['Marta C.', 'Jonah R.'], feeTbd: true, isAdmin: true })).toBe(
      "2 musicians get a notification and say if they’re in.",
    );
  });
});

describe('the review step', () => {
  it('says what happens next, from the lineup', () => {
    render(
      <CreateEventModal
        onClose={vi.fn()}
        onCreate={vi.fn()}
        draft={draftAt(2, { selectedMembers: ['bm-me', 'bm-2', 'bm-3'] }) as any}
        currentUserId="me"
        bandMembers={roster}
      />,
    );
    expect(screen.getByTestId('gig-next-step').textContent).toBe(
      "2 musicians get a notification and say if they’re in. Each musician sees only their own fee.",
    );
  });

  it('has no guests or playing time (they were never saved)', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(2) as any} currentUserId="me" bandMembers={roster} />);
    fireEvent.click(screen.getByText('Indoor or outdoor'));
    expect(screen.queryByText('Estimated guests')).toBeNull();
    expect(screen.queryByText('Performance duration')).toBeNull();
    expect(screen.getByText('Indoor')).toBeTruthy();
  });

  it('an untitled gig is named after its venue, never "New gig"', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(2) as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByRole('heading', { name: 'Gig at Blue Lantern' })).toBeTruthy();
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate.mock.calls[0] as unknown[])[0] as any).details.title).toBe('Gig at Blue Lantern');
  });

  it('no venue yet keeps "New gig"', () => {
    const d = draftAt(2);
    (d.state.details as any).venue = '';
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={d as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByRole('heading', { name: 'New gig', level: 3 })).toBeTruthy();
  });
});

describe('step 1', () => {
  it('plain words: event type chips, who is playing, what the extra fee is', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(0) as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.queryByText('Ceremony & reception')).toBeNull();
    expect(screen.getByRole('button', { name: 'Wedding' })).toBeTruthy();
    expect(screen.getByText("Who’s playing")).toBeTruthy();
    expect(screen.queryByText('Lineup preset')).toBeNull();
    expect(screen.getByText('Musicians · 1 of 3')).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. Sarah Miller or Brooklyn Bowl')).toBeTruthy();
    expect(
      screen.getByText("On top of the musicians’ fees: what the band keeps for gear, travel or extras. Members don’t see it."),
    ).toBeTruthy();
  });
});

describe('step 2', () => {
  it('asks for the date and times before the venue', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(1) as any} currentUserId="me" bandMembers={roster} />);
    const date = screen.getByText('Event date');
    const venue = screen.getByText('Venue / location');
    expect(date.compareDocumentPosition(venue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('editing a gig', () => {
  it('has no guests or duration field', () => {
    render(
      <CreateEventModal
        onClose={vi.fn()}
        onCreate={vi.fn()}
        editingEvent={{ id: 3, eventId: 'evt-3', title: 'Rooftop Session', status: 'CONFIRMED', eventType: 'club', date: '2099-11-13', time: '21:00', location: 'Aurora Rooftop', price: '1200' }}
        currentUserId="me"
        bandMembers={roster}
      />,
    );
    for (const section of ['Event basics & client', 'Band & compensation']) fireEvent.click(screen.getByText(section));
    expect(screen.queryByText('Guests')).toBeNull();
    expect(screen.queryByText('Duration')).toBeNull();
  });
});
