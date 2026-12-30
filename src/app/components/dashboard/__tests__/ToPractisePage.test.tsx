import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';
import type { RehearsalNote } from '@/lib/rehearsalNotes';

/** Plan live v2 Q4: the To practice page, with what I hid from Home. */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const ME = 'u-me';
const state = vi.hoisted(() => ({ notes: [] as unknown[], hidden: new Set<string>(), unread: false }));
const practised = vi.fn();
const hide = vi.fn((ids: string[], value: boolean) => {
  for (const id of ids) {
    if (value) state.hidden.add(id);
    else state.hidden.delete(id);
  }
});
vi.mock('@/app/components/event/useBandNotes', () => ({
  BAND_NOTES_CHANGED: 'bw:band-notes-changed',
  useBandNotes: () => ({ notes: state.notes, hidden: new Set(state.hidden), hide, loaded: true, unread: state.unread, practised, ok: vi.fn() }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ isAdmin: false, selectedBand: { id: 'b', name: 'Velvet Static' }, bands: [] }) }));
vi.mock('@/lib/flags', () => ({ useBandFlag: () => true }));
const openSongPage = vi.fn(async () => true);
vi.mock('@/lib/practiceOpen', () => ({ openPracticeSong: (...a: unknown[]) => openSongPage(...(a as [])) }));

import { ToPractisePage } from '../ToPractisePage';
import { openToPractise, closeToPractise } from '@/lib/toPractisePage';

let seq = 0;
const note = (over: Partial<RehearsalNote> = {}): RehearsalNote => ({
  id: `n${++seq}`,
  bandId: 'b',
  eventId: 'e',
  date: '2026-11-12',
  sessionId: null,
  songId: 's1',
  songTitle: 'Superstition',
  preset: 'ending',
  section: null,
  body: null,
  scope: 'band',
  status: 'open',
  markedAtS: null,
  createdBy: 'u-admin',
  okBy: null,
  okAt: null,
  createdAt: '2026-11-12T20:00:00.000Z',
  assignees: [],
  ...over,
});

beforeEach(() => {
  state.hidden = new Set();
  state.unread = false;
  state.notes = [
    note({ id: 'a' }),
    note({ id: 'm', scope: 'members', assignees: [{ userId: ME, practisedAt: null }] }),
    note({ id: 'p', songId: 's2', songTitle: 'Paper Boats', date: '2026-11-19' }),
  ];
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => closeToPractise());
  cleanup();
});

describe('To practice page', () => {
  it('lists every song on my Home, with its notes and Practiced for mine', () => {
    render(<ToPractisePage />);
    act(() => openToPractise());
    const page = screen.getByRole('dialog', { name: 'To practice' });
    expect(within(page).getByRole('button', { name: /On Home/ })).toHaveAttribute('aria-pressed', 'true');
    const song = within(page).getByRole('region', { name: 'To practice · Superstition' });
    expect(within(song).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(within(song).getByRole('button', { name: /practiced/i }));
    expect(practised).toHaveBeenCalledWith('m', true);
  });

  it('Hide from Home moves the song to Hidden; Show on Home brings it back', () => {
    const { rerender } = render(<ToPractisePage />);
    act(() => openToPractise());
    const page = () => screen.getByRole('dialog', { name: 'To practice' });
    fireEvent.click(within(page()).getByRole('button', { name: 'Hide Superstition from Home' }));
    expect(hide).toHaveBeenCalledWith(expect.arrayContaining(['a', 'm']), true);
    rerender(<ToPractisePage />);
    expect(within(page()).queryByRole('region', { name: 'To practice · Superstition' })).toBeNull();
    fireEvent.click(within(page()).getByRole('button', { name: /Hidden/ }));
    const hiddenSong = within(page()).getByRole('region', { name: 'To practice · Superstition' });
    fireEvent.click(within(hiddenSong).getByRole('button', { name: 'Show Superstition on Home' }));
    expect(hide).toHaveBeenLastCalledWith(expect.arrayContaining(['a', 'm']), false);
    rerender(<ToPractisePage />);
    expect(within(page()).getByText(/No hidden songs/)).toBeInTheDocument();
  });

  it('opens straight on Hidden when asked, and a song opens its page', () => {
    state.hidden = new Set(['p']);
    render(<ToPractisePage />);
    act(() => openToPractise('hidden'));
    const page = screen.getByRole('dialog', { name: 'To practice' });
    expect(within(page).getByRole('button', { name: /Hidden/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(page).getByRole('button', { name: 'Open Paper Boats' }));
    expect(openSongPage).toHaveBeenCalledWith('s2', 'b', { title: 'Paper Boats', userId: 'u-me', page: true });
    // Case 57: the list stays under the song (closing it comes back here), never closed with nothing open.
    expect(screen.getByRole('dialog', { name: 'To practice' })).toBeTruthy();
  });
});

// Owner, 11 Dec: a card that leads somewhere opens on a tap anywhere on it.
describe('To practice page: the whole song card opens the song', () => {
  it('a tap on a note opens the song; Practiced and Hide from Home keep their own action', () => {
    render(<ToPractisePage />);
    act(() => openToPractise());
    const song = screen.getByRole('region', { name: 'To practice · Superstition' });
    fireEvent.click(within(song).getByRole('button', { name: /practiced/i }));
    fireEvent.click(within(song).getByRole('button', { name: /Hide Superstition from Home/ }));
    expect(openSongPage).not.toHaveBeenCalled();
    cleanup();
    render(<ToPractisePage />);
    act(() => openToPractise());
    const again = screen.getByRole('region', { name: 'To practice · Paper Boats' });
    fireEvent.click(within(again).getAllByRole('listitem')[0]);
    expect(openSongPage).toHaveBeenCalledTimes(1);
  });
});

// Offline study, Dec 24: with no signal the page said there was nothing to practice.
it('notes that could not be read: said so, with Try again; not "Nothing to practice"', () => {
  state.notes = [];
  state.unread = true;
  render(<ToPractisePage />);
  act(() => openToPractise());
  expect(screen.getByText('Couldn’t load the notes from rehearsals')).toBeTruthy();
  expect(screen.queryByText(/Nothing to practice/)).toBeNull();
});
