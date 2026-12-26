import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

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
import { reportNetworkStatus } from '@/lib/offline/networkState';

// Gig wizard clarity (owner, Dec 15): a title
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

describe('before Create', () => {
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

  it('with no signal: saved here, the musicians are told later, as New rehearsal says', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(2, { selectedMembers: ['bm-me', 'bm-2', 'bm-3'] }) as any} currentUserId="me" bandMembers={roster} />);
    act(() => reportNetworkStatus(false));
    expect(screen.getByTestId('gig-next-step').textContent).toBe('No signal: it’s saved on this device. 2 members get a notification when you’re back online. Each musician sees only their own fee.');
    act(() => reportNetworkStatus(true));
    expect(screen.getByTestId('gig-next-step').textContent).toContain('get a notification and say if they’re in.');
  });

  it('an untitled gig is named after its venue, never "New gig"', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draftAt(2) as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByPlaceholderText('Gig at Blue Lantern')).toBeTruthy();
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate.mock.calls[0] as unknown[])[0] as any).details.title).toBe('Gig at Blue Lantern');
  });

  it('no venue yet keeps "New gig"', () => {
    const d = draftAt(2);
    (d.state.details as any).venue = '';
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={d as any} currentUserId="me" bandMembers={roster} />);
    expect(screen.getByPlaceholderText('New gig')).toBeTruthy();
  });
});

describe('the kind of gig, the client and who plays', () => {
  it('plain words: event type chips, who is playing, what the extra fee is', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(0, { wizard: 4 }) as any} currentUserId="me" bandMembers={roster} />);
    for (const row of [/^Kind of gig/, /^Client/, /^Who plays/]) fireEvent.click(screen.getByRole('button', { name: row }));
    expect(screen.queryByText('Ceremony & reception')).toBeNull();
    expect(screen.getByRole('button', { name: 'Wedding' })).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. Sarah Miller or Brooklyn Bowl')).toBeTruthy();
    expect(screen.getAllByText("Who’s playing").length).toBeGreaterThan(0);
    expect(screen.queryByText('Lineup preset')).toBeNull();
    expect(screen.getByRole('button', { name: /^Who plays/ }).textContent).toContain('1 musician');
    expect(
      screen.getByText("On top of the musicians’ fees: what the band keeps for gear, travel or extras. Members don’t see it."),
    ).toBeTruthy();
  });
});

describe('when and where', () => {
  it('asks for the date and times before the venue', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn()} draft={draftAt(0) as any} currentUserId="me" bandMembers={roster} />);
    const date = screen.getByText('Date');
    const venue = screen.getByText('Place');
    expect(date.compareDocumentPosition(venue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
