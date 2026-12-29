import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

// 250: a residency starts from the gig wizard ("Same venue every week?"),
// for admins creating a new gig only. Band, pricing, songs and tasks are mocks.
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
// A created residency remembers its lineup: each test starts with none.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: drafts.save,
  deleteEventDraft: drafts.del,
}));

vi.mock('@/app/components/residency/ResidencyForm', () => ({
  ResidencyForm: ({ bandId, members, defaultMemberIds, onCreated, onPreview, seed }: { seed?: unknown; bandId: string; members: { user_id: string }[]; defaultMemberIds?: string[]; onCreated: (c: unknown, lineup: string[]) => void; onPreview?: (p: unknown) => void }) => (
    <>
      <button type="button" data-seed={JSON.stringify(seed ?? null)} data-default-lineup={(defaultMemberIds ?? []).join(',')} onClick={() => onCreated({ series_id: 's1', event_ids: [], nights: 29, first: '2026-12-19', last: '2027-03-27' }, ['u-me', 'u-leo'])}>
        Residency form {bandId} {members.map((m) => m.user_id).join(',')}
      </button>
      <button type="button" onClick={() => onPreview?.({ venue: 'Blue Note', city: 'New York', datesLabel: '29 nights · every Fri & Sat · Dec 19 – Mar 27', startTime: '21:00', endTime: '23:30', memberIds: ['u-me', 'u-leo'] })}>
        Type the residency
      </button>
    </>
  ),
}));
// Laptop pose: the gig preview fills the Display above the fields.
const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/app/components/duo', async (orig) => ({
  ...(await orig<typeof import('@/app/components/duo')>()),
  useLaptopPose: () => pose.laptop,
}));

import { CreateEventModal } from '../CreateEventModal';

const members = [
  { id: 'm1', user_id: 'u-me', name: 'Ada Admin', role: 'admin', fee: '0', initials: 'AA', instrument: 'Vocals' },
  { id: 'm2', user_id: 'u-leo', name: 'Leo Drums', role: 'member', fee: '200', initials: 'LD', instrument: 'Drums' },
];

describe('gig wizard · residency entry', () => {
  it('admins creating a gig can start a residency; it closes the wizard once every night is created', () => {
    band.isAdmin = true;
    const onClose = vi.fn();
    const onResidencyCreated = vi.fn();
    render(<CreateEventModal onClose={onClose} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" onResidencyCreated={onResidencyCreated} />);
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(screen.getByRole('button', { name: /Residency form band-1 u-me,u-leo/ }));
    expect(onResidencyCreated).toHaveBeenCalledWith(expect.objectContaining({ series_id: 's1', nights: 29 }));
    expect(onClose).toHaveBeenCalled();
  });

  it('review: a created residency removes its autosaved draft (no Draft left on Home)', () => {
    band.isAdmin = true;
    drafts.del.mockClear();
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" onResidencyCreated={vi.fn()} />);
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(screen.getByRole('button', { name: /Residency form band-1 u-me,u-leo/ }));
    expect(drafts.del).toHaveBeenCalled();
  });

  it('is one of the optional parts, off until tapped (2.0)', () => {
    band.isAdmin = true;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" />);
    const entry = within(screen.getByTestId('gig-extras')).getByTestId('residency-entry');
    expect(entry).toHaveTextContent('No · one night');
  });

  it('starts from the wizard’s lineup, the band’s usual one (#628), not the whole band', () => {
    band.isAdmin = true;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" />);
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    // No last gig and no price list yet: the usual lineup is just you.
    expect(screen.getByRole('button', { name: /Residency form band-1/ })).toHaveAttribute('data-default-lineup', 'u-me');
  });

  it('the residency’s lineup becomes the band’s usual one: the next gig starts from it', () => {
    band.isAdmin = true;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" onResidencyCreated={vi.fn()} />);
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    fireEvent.click(screen.getByRole('button', { name: /Residency form band-1 u-me,u-leo/ }));
    // Stored as band member ids, like a one-night gig's lineup.
    expect(JSON.parse(localStorage.getItem('bw-last-gig-lineup:band-1') ?? 'null')).toEqual(['m1', 'm2']);
    cleanup();
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" />);
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    expect(screen.getByRole('button', { name: /Residency form band-1/ })).toHaveAttribute('data-default-lineup', 'u-me,u-leo');
  });

  it('not when editing a gig, and not for members', () => {
    band.isAdmin = true;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={{ id: 3, eventId: 'e3', title: 'Rooftop', status: 'CONFIRMED', date: '2099-11-13', time: '21:00', location: 'The Loft', price: '0' }} currentUserId="u-me" />);
    expect(screen.queryByTestId('residency-entry')).toBeNull();
    cleanup();
    band.isAdmin = false;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" />);
    expect(screen.queryByTestId('residency-entry')).toBeNull();
    band.isAdmin = true;
  });

  it('Laptop pose: while the residency form is open, the preview shows the residency, not a one-night gig', () => {
    band.isAdmin = true;
    pose.laptop = true;
    try {
      render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" />);
      expect(screen.getByRole('region', { name: 'Gig preview' })).toBeInTheDocument();
      fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Type the residency' }));
      const preview = screen.getByRole('region', { name: 'Residency preview' });
      expect(preview).toHaveTextContent('29 nights · every Fri & Sat · Dec 19 – Mar 27');
      expect(preview).toHaveTextContent('Blue Note, New York');
      expect(preview).toHaveTextContent('Ada Admin, Leo Drums');
      expect(preview).not.toHaveTextContent('Date TBD');
      // One arrow only, the form's own: back to one night, the gig preview again. New gig's arrow steps aside.
      fireEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.queryByRole('region', { name: 'Residency preview' })).toBeNull();
      expect(screen.getByRole('region', { name: 'Gig preview' })).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Back' }).length).toBeGreaterThan(0);
    } finally {
      pose.laptop = false;
    }
  });

  // Walk 7, F5.
  it('opens with what New gig already says: venue, day, time', () => {
    band.isAdmin = true;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} bandMembers={members as any} currentUserId="u-me" initialDate="2099-11-14" />);
    fireEvent.change(screen.getByPlaceholderText(/venue|Blue Note|e\.g\./i), { target: { value: 'Riverstone Hall' } });
    fireEvent.click(within(screen.getAllByTestId('residency-entry')[0]).getByRole('button', { name: /^Repeats every week/ }));
    const seed = JSON.parse(screen.getByRole('button', { name: /Residency form band-1/ }).getAttribute('data-seed')!);
    expect(seed).toMatchObject({ venue: 'Riverstone Hall', weekdays: [6], from: '2099-11-14' });
  });

  it('not in the quote wizard', () => {
    band.isAdmin = true;
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} initialType={'quote' as any} bandMembers={members as any} currentUserId="u-me" />);
    expect(screen.queryByTestId('residency-entry')).toBeNull();
  });
});
