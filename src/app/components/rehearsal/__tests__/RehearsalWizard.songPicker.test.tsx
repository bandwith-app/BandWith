import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

// 12-11 one song picker: the new rehearsal's songs are picked in the same
// sheet as a gig's sets (#536): several at once, "In set" on songs already
// picked, unticking one takes it out. Made-up songs (New York band).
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

import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';
import { RehearsalCreationWizard } from '../RehearsalCreationWizard';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function toSongs() {
  render(<RehearsalCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: /^What to practice/ }));
}
const picker = () => screen.getAllByRole('dialog').find((d) => within(d).queryByPlaceholderText('Title or artist'))!;

describe('New rehearsal: the one song picker', () => {
  it('picks several songs at once and marks them In set next time', async () => {
    await toSongs();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add songs' })[0]);
    fireEvent.click(await within(picker()).findByRole('button', { name: /Brooklyn Lights/ }));
    fireEvent.click(within(picker()).getByRole('button', { name: /Harbor Fog/ }));
    fireEvent.click(within(picker()).getByRole('button', { name: 'Add 2 songs' }));
    await waitFor(() => expect(screen.queryAllByPlaceholderText('Title or artist')).toHaveLength(0));
    expect(screen.getByText('Brooklyn Lights')).toBeTruthy();
    expect(screen.getByText('Harbor Fog')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Add songs' })[0]);
    const row = await within(picker()).findByRole('button', { name: /Brooklyn Lights/ });
    expect(within(row).getByText('In set')).toBeTruthy();
    // Unticking a picked song takes it out of the rehearsal.
    fireEvent.click(row);
    fireEvent.click(within(picker()).getByRole('button', { name: 'Save: Update setlist' }));
    await waitFor(() => expect(screen.queryByText('Brooklyn Lights')).toBeNull());
    expect(screen.getByText('Harbor Fog')).toBeTruthy();
  });

  it('a song taken out has an Undo: back at its place', async () => {
    const toasts: AppToast[] = [];
    const hear = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
    window.addEventListener(APP_TOAST_EVENT, hear);
    await toSongs();
    fireEvent.click(screen.getAllByRole('button', { name: 'Add songs' })[0]);
    fireEvent.click(await within(picker()).findByRole('button', { name: /Brooklyn Lights/ }));
    fireEvent.click(within(picker()).getByRole('button', { name: /Harbor Fog/ }));
    fireEvent.click(within(picker()).getByRole('button', { name: 'Add 2 songs' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Brooklyn Lights' }));
    expect(screen.queryByRole('button', { name: 'Remove Brooklyn Lights' })).toBeNull();
    const last = toasts[toasts.length - 1];
    expect([last?.message, last?.action?.label]).toEqual(['“Brooklyn Lights” removed', 'Undo']);
    act(() => last.action!.onClick());
    expect(screen.getAllByRole('button', { name: /^Remove (Brooklyn|Harbor)/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Remove Brooklyn Lights', 'Remove Harbor Fog']);
    window.removeEventListener(APP_TOAST_EVENT, hear);
  });
});
