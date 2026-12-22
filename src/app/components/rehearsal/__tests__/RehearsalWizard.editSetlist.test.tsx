import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

// Urgent 12-20, case 233 (L-A4): the old Edit rehearsal page starts from no
// songs and never reads the rehearsal's setlist. Its save now says so: the
// songs may replace only the setlist it opened with while that is still
// empty (AuthenticatedApp → saveExistingGigSetlist checks it on the server).
const band = vi.hoisted(() => ({ isAdmin: true }));
// The song ids of the rehearsal's setlist on the server (review item 5).
const saved = vi.hoisted(() => ({ ids: [] as string[], error: null as Error | null }));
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
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({
    data: [
      { id: 's1', title: 'Brooklyn Lights', artist: 'Hudson Line', duration_seconds: 240 },
      { id: 's2', title: 'Queens Express', artist: 'Hudson Line', duration_seconds: 200 },
      { id: 's3', title: 'Harbor Fog', artist: 'Hudson Line', duration_seconds: 180 },
    ],
    error: null,
  })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  getSetlistSongIds: vi.fn(async (ids: string[]) => ({
    data: new Map(saved.error ? [] : ids.map((id) => [id, saved.ids])),
    error: saved.error,
  })),
}));
// The date field as a plain input showing its value.
vi.mock('@/app/components/ui/DatePicker', async (orig) => ({
  ...(await orig<typeof import('@/app/components/ui/DatePicker')>()),
  DatePicker: ({ id, value }: { id?: string; value?: string }) => <input id={id} data-testid={id} value={value || ''} readOnly />,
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

// The venue field as a plain input.
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <input aria-label="Location / studio" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

import { RehearsalCreationWizard } from '../RehearsalCreationWizard';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  saved.ids = [];
  saved.error = null;
});

const editing = {
  id: 7,
  eventId: 'ev-weekly',
  setlistId: 'sl-weekly',
  title: 'Weekly rehearsal',
  status: 'confirmed',
  date: '2027-01-14',
  time: '19:00',
  endTime: '22:00',
  location: 'Blackbox Studios',
  venueAddress: '48 Ingraham St, Brooklyn',
  price: '0',
  eventType: 'rehearsal',
};

describe('Edit rehearsal page: what its save may replace (233)', () => {
  it('sends the setlist it opened with, as an empty one', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} editingEvent={editing} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const sent = (onCreate.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(sent._editing).toBe(true);
    expect(sent._setlistExpected).toEqual({ id: 'sl-weekly', songs: [] });
  });

  // #742 R1: without it, a lineup not saved with the signal lost read as changed by someone else.
  it('sends who was on it when it opened', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} editingEvent={{ ...editing, memberUserIds: ['me', 'sam'] }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect((onCreate.mock.calls[0] as unknown[])[0]).toMatchObject({ _loadedMemberIds: ['me', 'sam'] });
  });

  it('a rehearsal with no setlist: none expected (a new one is made)', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} editingEvent={{ ...editing, setlistId: undefined }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate.mock.calls[0] as unknown[])[0] as Record<string, unknown>)._setlistExpected).toEqual({ id: null, songs: [] });
  });
});

// Review of 233 (item 5): the page can't show the rehearsal's songs, so with
// songs in its setlist it offers no song picker; it sends you to the Setlist
// sheet. The server's check stays as a backstop.
describe('Edit rehearsal page: songs already in the setlist (233 review)', () => {
  const NOTE = "Edit focus songs from the rehearsal's Setlist sheet.";
  const openSetlistSection = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^04\s*Setlist/ }));
  };

  it('no song picker, a pointer to the Setlist sheet', async () => {
    saved.ids = ['s1', 's2'];
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={editing} />);
    await openSetlistSection();
    expect(await screen.findByText(NOTE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add songs' })).toBeNull();
    expect(screen.queryByRole('button', { name: /New setlist/ })).toBeNull();
  });

  it("the setlist couldn't be read: no picker either", async () => {
    saved.error = new Error('offline');
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={editing} />);
    await openSetlistSection();
    expect(await screen.findByText(NOTE)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add songs' })).toBeNull();
  });

  it('an empty setlist, or none: songs can be added here', async () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={editing} />);
    await openSetlistSection();
    expect(await screen.findByRole('button', { name: 'Add songs' })).toBeTruthy();
    expect(screen.queryByText(NOTE)).toBeNull();
    cleanup();
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={{ ...editing, setlistId: undefined }} />);
    await openSetlistSection();
    expect(await screen.findByRole('button', { name: 'Add songs' })).toBeTruthy();
  });
});
