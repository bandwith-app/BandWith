/**
 * Dec 20 feedback 94/302: editing a rehearsal asked on Close / Back only; the
 * tab bar, the menu or a notification (runGuarded) closed it with the
 * changes gone. Now they ask too; untouched, they go at once.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen, within, act, waitFor } from '@testing-library/react';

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
import { runGuarded } from '@/lib/unsavedGuard';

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

describe('Edit rehearsal and navigation (94, 302)', () => {
  it('untouched: runGuarded runs at once', async () => {
    render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn(async () => true)} editingEvent={editing} />);
    await screen.findAllByLabelText('Location / studio');
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('changed: runGuarded asks; Keep editing stays, Discard closes and goes on', async () => {
    const onClose = vi.fn();
    const onDismiss = vi.fn();
    render(<RehearsalCreationWizard onClose={onClose} onDismiss={onDismiss} onCreate={vi.fn(async () => true)} editingEvent={editing} />);
    fireEvent.change((await screen.findAllByLabelText('Location / studio'))[0], { target: { value: 'Rivington Studios' } });
    const go = vi.fn();
    const cancel = vi.fn();
    act(() => runGuarded(go, cancel));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => runGuarded(go));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    // Discard closes without going back to the event; the move goes on.
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('changed: the question offers Save; Save saves the rehearsal, then the move goes on', async () => {
    const onCreate = vi.fn(async () => true);
    render(<RehearsalCreationWizard onClose={vi.fn()} onDismiss={vi.fn()} onCreate={onCreate} editingEvent={editing} />);
    fireEvent.change((await screen.findAllByLabelText('Location / studio'))[0], { target: { value: 'Rivington Studios' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    fireEvent.click(within(q).getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(go).toHaveBeenCalledTimes(1));
  });
});
