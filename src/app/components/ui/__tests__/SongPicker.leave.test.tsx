/**
 * Dec 20 feedback 23 (song picker): songs ticked and a tap outside: the
 * picker asks first; untouched it closes at once. Made-up songs.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, profile: null }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({
    data: [
      { id: 'song-1', band_id: 'band-1', title: 'Ferry Lights', artist: 'The Hudson Line', status: 'ready' },
      { id: 'song-2', band_id: 'band-1', title: 'Queensboro', artist: 'The Hudson Line', status: 'ready' },
    ],
    error: null,
  })),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SongPicker } from '../SongPicker';

afterEach(cleanup);
const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;

const Host: React.FC<{ onAdd: (ids: string[]) => void }> = ({ onAdd }) => {
  const [open, setOpen] = useState(true);
  return (
    <>
      <span>{open ? 'picker open' : 'picker closed'}</span>
      <SongPicker isOpen={open} onClose={() => setOpen(false)} onSelect={() => {}} multiSelect onSelectMultiple={(s) => onAdd(s.map((x) => x.id))} />
    </>
  );
};

describe('song picker: leaving (23)', () => {
  it('untouched: a tap outside closes at once', async () => {
    render(<Host onAdd={() => {}} />);
    await screen.findByText('Ferry Lights');
    fireEvent.click(scrim());
    expect(screen.getByText('picker closed')).toBeTruthy();
  });

  it('songs ticked: a tap outside asks; Save adds them, Discard drops them', async () => {
    const onAdd = vi.fn();
    render(<Host onAdd={onAdd} />);
    fireEvent.click(await screen.findByText('Ferry Lights'));
    fireEvent.click(scrim());
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(screen.getByText('picker open')).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save your changes?' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Add 1 song' })).toBeTruthy();
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('picker closed')).toBeTruthy());
    expect(onAdd).toHaveBeenCalledWith(['song-1']);
  });

  it('Discard closes without adding', async () => {
    const onAdd = vi.fn();
    render(<Host onAdd={onAdd} />);
    fireEvent.click(await screen.findByText('Queensboro'));
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.getByText('picker closed')).toBeTruthy());
    expect(onAdd).not.toHaveBeenCalled();
  });
});

describe('song picker: the order (walk D7)', () => {
  it('adds the songs in the order they were ticked', async () => {
    const onAdd = vi.fn();
    render(<Host onAdd={onAdd} />);
    fireEvent.click(await screen.findByText('Queensboro'));
    fireEvent.click(screen.getByText('Ferry Lights'));
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 songs' }));
    expect(onAdd).toHaveBeenCalledWith(['song-2', 'song-1']);
  });
});
