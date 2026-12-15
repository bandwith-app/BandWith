/**
 * Owner 12-15 (ux-band L5): onboarding's Import took only a CSV/TXT file.
 * Now a song list can be pasted, and an iReal Pro playlist (a link, or the
 * HTML file iReal Pro shares) brings its songs with their chord charts.
 * Made-up charts and band (New York), no real songs.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { scrambleMusic } from '@/lib/ireal';
import type { OnboardingSong } from '@/lib/OnboardingContext';

const ob = vi.hoisted(() => ({ addSongs: vi.fn(), songs: [] as { id: string; title: string; artist?: string }[] }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ songs: ob.songs, addSong: vi.fn(), removeSong: vi.fn(), addSongs: ob.addSongs, path: 'creator' }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

import { AddSongs } from '../AddSongs';

const field = (title: string, key: string, bpm: string) =>
  [title, 'Doe Jane', '', 'Medium Swing', key, '', scrambleMusic('{*AT44C^7 A-7 |D-7 G7 |C6 |x Z'), 'Jazz-Medium Swing', bpm, '1'].join('=');
const playlist = `irealb://${encodeURIComponent([field('Hudson Blue', 'Eb', '132'), field('Queens Express', 'F#-', '0'), 'Gigs NYC'].join('==='))}`;

beforeEach(() => {
  ob.addSongs.mockClear();
  ob.songs = [];
});
afterEach(cleanup);

const openImport = () => {
  render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
};
const added = () => ob.addSongs.mock.calls[0][0] as OnboardingSong[];

describe('onboarding Import: paste a list, or an iReal Pro playlist', () => {
  it('a pasted list adds one song per line', () => {
    openImport();
    fireEvent.change(screen.getByLabelText('Paste a song list or an iReal Pro link'), {
      target: { value: 'Brooklyn Bridge - The Hudson Line\nQueens Express\n' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add these songs' }));
    expect(added().map((s) => [s.title, s.artist, s.source])).toEqual([
      ['Brooklyn Bridge', 'The Hudson Line', 'import'],
      ['Queens Express', undefined, 'import'],
    ]);
    expect(screen.getByRole('status').textContent).toBe('Imported 2 songs.');
    expect((screen.getByLabelText('Paste a song list or an iReal Pro link') as HTMLTextAreaElement).value).toBe('');
  });

  it('a pasted iReal Pro link adds its songs with key, tempo and chord chart', () => {
    ob.songs = [{ id: 'x', title: 'Queens Express' }];
    openImport();
    fireEvent.change(screen.getByLabelText('Paste a song list or an iReal Pro link'), { target: { value: `Our set: ${playlist}` } });
    fireEvent.click(screen.getByRole('button', { name: 'Add these songs' }));
    const songs = added();
    expect(songs).toHaveLength(1);
    expect(songs[0]).toMatchObject({ title: 'Hudson Blue', artist: 'Doe Jane', key: 'Eb', bpm: 132, source: 'import' });
    expect(songs[0].chart?.sections.length).toBeGreaterThan(0);
    expect(screen.getByRole('status').textContent).toBe('Imported 1 new song (1 already in your list).');
  });

  it('an iReal Pro HTML file adds its songs too', async () => {
    openImport();
    const html = `<!DOCTYPE html><html><body><a href="${playlist}">Gigs NYC</a></body></html>`;
    const file = new File([html], 'Gigs NYC.html', { type: 'text/html' });
    Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(html).buffer });
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.accept).toContain('.html');
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(ob.addSongs).toHaveBeenCalled());
    expect(added().map((s) => [s.title, s.key])).toEqual([
      ['Hudson Blue', 'Eb'],
      ['Queens Express', 'F#m'],
    ]);
  });
});
