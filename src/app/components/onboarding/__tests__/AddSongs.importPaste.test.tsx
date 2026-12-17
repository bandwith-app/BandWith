/**
 * Song editor redesign (12-15): onboarding's Import had only a CSV/TXT file.
 * It also takes a list pasted from Notes or a chat, and songs from iReal Pro
 * (the song editor's import), chords kept.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const ob = vi.hoisted(() => ({ addSong: vi.fn(), addSongs: vi.fn() }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ songs: [], addSong: ob.addSong, removeSong: vi.fn(), addSongs: ob.addSongs, path: 'creator' }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
// The import sheet itself is the song editor's (tested there): here it hands back one iReal Pro song.
vi.mock('@/app/components/rehearsal/ChordImportSheet', () => ({
  ChordImportSheet: ({ open, onPick }: { open: boolean; onPick: (s: unknown) => void }) =>
    open ? (
      <button type="button" onClick={() => onPick({ title: 'Autumn Leaves', artist: 'Joseph Kosma', key: 'Gm', bpm: 120, chart: { title: 'Autumn Leaves', composer: 'Joseph Kosma', key: 'G-', bars: [] } })}>
        pick from iReal
      </button>
    ) : null,
}));

import { AddSongs } from '../AddSongs';

beforeEach(() => {
  ob.addSong.mockClear();
  ob.addSongs.mockClear();
});
afterEach(cleanup);

describe('onboarding: Import songs', () => {
  it('takes a pasted list, one song per line', () => {
    render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.click(screen.getByRole('button', { name: /paste a list/i }));
    fireEvent.change(screen.getByLabelText(/your song list/i), { target: { value: 'Superstition - Stevie Wonder\nSeptember - Earth, Wind & Fire\n' } });
    fireEvent.click(screen.getByRole('button', { name: /add these songs/i }));
    expect(ob.addSongs).toHaveBeenCalledWith([
      expect.objectContaining({ title: 'Superstition', artist: 'Stevie Wonder', source: 'import' }),
      expect.objectContaining({ title: 'September', source: 'import' }),
    ]);
  });

  it('takes a song from iReal Pro, its chord chart kept', () => {
    render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.click(screen.getByRole('button', { name: /iReal Pro/i }));
    fireEvent.click(screen.getByRole('button', { name: 'pick from iReal' }));
    expect(ob.addSong).toHaveBeenCalledWith(expect.objectContaining({ title: 'Autumn Leaves', artist: 'Joseph Kosma', key: 'Gm', bpm: 120, source: 'import', chordChart: expect.objectContaining({ title: 'Autumn Leaves' }) }));
  });
});
