import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';

// 12-11 (simpler sets) in the new-gig form: "Manual" added an "Untitled song"
// that could not be typed and was dropped on save, the set name typed in
// "Set name..." was never saved, and a song of Set 1 added to Set 2 was in
// the setlist twice. Made-up data (New York).
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Five' }, bands: [], isAdmin: true }),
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
vi.mock('@/lib/wizardDrafts', async (orig) => ({
  ...(await orig<typeof import('@/lib/wizardDrafts')>()),
  saveEventDraft: vi.fn(),
  deleteEventDraft: vi.fn(),
}));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: any) =>
    p.isOpen ? (
      <div>
        <p>picker for {p.overline}</p>
        <button type="button" onClick={() => p.onSelectMultiple([{ id: 'A', title: 'Autumn in New York', artist: 'Vernon Duke' }])}>
          picker: add Autumn in New York
        </button>
        <button type="button" onClick={() => p.onSelect({ id: 'C', title: 'Canal Street', artist: 'Trad.' })}>picker: one more</button>
        <button type="button" onClick={() => p.onRemoveSelected(['C'])}>picker: untick it</button>
        <button type="button" onClick={p.onClose}>picker: close</button>
      </div>
    ) : null,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateEventModal } from '../CreateEventModal';
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';

const draft = {
  id: 'draft-1',
  userId: 'me',
  bandId: 'band-1',
  title: 'Club night',
  savedAt: '2099-01-01T00:00:00.000Z',
  state: {
    step: 2,
    eventType: 'club',
    details: { title: 'Club night', date: '2099-12-01', startTime: '21:00', endTime: '23:30', venue: 'Blue Note' },
    titleManuallyEdited: true,
    selectedMembers: [],
    setlist: [
      {
        uid: 'set-a',
        title: 'Set 1',
        songs: [
          { uid: 'sg-a', songId: 'A', title: 'Autumn in New York', artist: 'Vernon Duke' },
          { uid: 'sg-b', songId: 'B', title: 'Harlem Nocturne', artist: 'Earle Hagen' },
        ],
      },
    ],
  },
};

const sentSets = (onCreate: ReturnType<typeof vi.fn>) =>
  (((onCreate.mock.calls[0] as unknown[])[0] as any).setlist || []).map((s: any) => (s.songs || []).map((sg: any) => sg.songId));

afterEach(cleanup);

describe('the sets of a new gig', () => {
  it('has no "Manual" row and no set name to type', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} draft={draft as any} currentUserId="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Setlist/ }));
    expect(screen.getByText('Harlem Nocturne')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manual' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Set name' })).toBeNull();
  });

  it('New set, then a song of Set 1 added to Set 2: it moves, it is sent once', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draft as any} currentUserId="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Setlist/ }));
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add songs to Set 2' }));
    expect(screen.getByText('picker for Set 2')).toBeTruthy();
    fireEvent.click(screen.getByText('picker: add Autumn in New York'));
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentSets(onCreate)).toEqual([['B'], ['A']]);
  });

  it('a spare added one by one and unticked, the picker still open, is out again (366)', async () => {
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={draft as any} currentUserId="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Setlist/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add spares' }));
    fireEvent.click(screen.getByText('picker: one more'));
    expect(screen.getByText('Canal Street')).toBeTruthy();
    fireEvent.click(screen.getByText('picker: untick it'));
    expect(screen.queryByText('Canal Street')).toBeNull();
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentSets(onCreate).flat()).toEqual(['A', 'B']);
  });

  it('New set, the picker closed with nothing: no empty set is left (366)', () => {
    render(<CreateEventModal onClose={vi.fn()} onCreate={vi.fn(async () => true)} draft={draft as any} currentUserId="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Setlist/ }));
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(screen.getByText('picker: close'));
    expect(screen.queryByRole('button', { name: 'Add songs to Set 2' })).toBeNull();
  });

  it('a song or a set taken out has an Undo, and a song picked again keeps the key it had here', async () => {
    const toasts: AppToast[] = [];
    const hear = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);
    window.addEventListener(APP_TOAST_EVENT, hear);
    const [set] = draft.state.setlist;
    const inE = { ...draft, state: { ...draft.state, setlist: [{ ...set, songs: [{ ...set.songs[0], songKey: 'E', ownKey: 'C', setKey: 'E' }, set.songs[1]] }] } };
    const onCreate = vi.fn(async () => true);
    render(<CreateEventModal onClose={vi.fn()} onCreate={onCreate} draft={inE as any} currentUserId="me" />);
    fireEvent.click(screen.getByRole('button', { name: /^Setlist/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove song' })[1]);
    expect(screen.queryByText('Harlem Nocturne')).toBeNull();
    act(() => toasts[0].action!.onClick());
    expect(screen.getByText('Harlem Nocturne')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove song' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'New set' }));
    fireEvent.click(screen.getByText('picker: add Autumn in New York'));
    fireEvent.click(screen.getByRole('button', { name: 'Set 1 options' }));
    fireEvent.click(await screen.findByRole('button', { name: /remove set/i }));
    await waitFor(() => expect(toasts.map((x) => x.message)).toEqual(['“Harlem Nocturne” removed', '“Autumn in New York” removed', 'Set 1 removed']));
    act(() => toasts[2].action!.onClick());
    fireEvent.click(screen.getByText('Create gig'));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(sentSets(onCreate)).toEqual([['B'], ['A']]);
    expect((onCreate.mock.calls as any)[0][0].setlist[1].songs[0]).toMatchObject({ uid: 'sg-a', setKey: 'E' });
    window.removeEventListener(APP_TOAST_EVENT, hear);
  });
});
