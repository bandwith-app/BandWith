import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

// Urgent 12-20, case 233 (L-A4): the old Edit rehearsal page starts from no
// songs and never reads the rehearsal's setlist. Its save now says so: the
// songs may replace only the setlist it opened with while that is still
// empty (AuthenticatedApp → saveExistingGigSetlist checks it on the server).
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
  getSetlistSongIds: vi.fn(async () => ({ data: [], error: null })),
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

  it('a rehearsal with no setlist: none expected (a new one is made)', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={onCreate} editingEvent={{ ...editing, setlistId: undefined }} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save rehearsal' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(((onCreate.mock.calls[0] as unknown[])[0] as Record<string, unknown>)._setlistExpected).toEqual({ id: null, songs: [] });
  });
});
