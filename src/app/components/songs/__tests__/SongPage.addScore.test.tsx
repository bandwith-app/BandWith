import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/flags', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/flags')>()), useBandFlag: () => true }));
vi.mock('@/lib/services/songs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/songs')>()),
  getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })),
}));
vi.mock('@/lib/services/personalLayer', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/services/personalLayer')>()),
  usePersonalLayer: () => ({ notes: [], files: [] }),
}));
// The sheet where the parts are given out, standing in: its one button shares them.
vi.mock('@/app/components/score/ScorePartsSheet', () => ({
  ScorePartsSheet: ({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded?: () => void }) =>
    open ? (
      <button type="button" onClick={() => { onAdded?.(); onClose(); }}>
        Share the parts
      </button>
    ) : null,
}));

import { SongPage } from '../SongPage';
import type { Song } from '@/lib/services/songs';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('a digital score added from the song page', () => {
  it('leaves Files: what was added is on the page, not behind a sheet', async () => {
    localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 2, songs: [] }));
    const song = { id: 'song-1', band_id: 'band-1', title: 'Harbor Lights', status: 'ready', lyrics: 'Harbor lights' } as unknown as Song;
    const nothing = () => {};
    render(<SongPage song={song} isAdmin pane={false} onClose={nothing} onPlay={nothing} onOpenChart={nothing} onEdit={nothing} onSuggestChange={nothing} onSetStatus={nothing} onDelete={nothing} onOpenExternal={nothing} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open the menu: play, edit, and more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Files/ }));
    const files = await screen.findByRole('dialog', { name: 'Files' });
    fireEvent.click(within(files).getByRole('button', { name: 'Add a digital score' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Share the parts' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Files' })).toBeNull());
  });
});
