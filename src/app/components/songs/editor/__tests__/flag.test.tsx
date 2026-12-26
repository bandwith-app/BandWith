// song_page_v2 switched off: the editor from before, Easy and Expert. On (2.0, for everybody): the one editor.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', async () => {
  const { createContext } = await import('react');
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [{ user_id: 'me', instrument: 'Guitar' }] }, isAdmin: true });
  return { default: createContext(undefined), useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<object>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<object>()), getSongUsage: vi.fn(async () => ({ setlists: [], gigs: [] })), getBandGenres: vi.fn(async () => []) }));

import { SongPage } from '../../SongPage';
import type { Song } from '@/lib/services/songs';

const song = { id: 'song-1', band_id: 'band-1', title: 'Harbor Lights', artist: 'Nora Whitfield', key: 'G', bpm: 88, status: 'learning', priority: 'normal', lyrics: '# Verse\n[G]Harbor lights' } as unknown as Song;
const show = () =>
  render(<SongPage song={song} isAdmin pane={false} onClose={vi.fn()} onPlay={vi.fn()} onOpenChart={vi.fn()} onEdit={vi.fn()} onSuggestChange={vi.fn()} onSetStatus={vi.fn()} onDelete={vi.fn()} onOpenExternal={vi.fn()} />);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it('off: the editor from before', async () => {
  localStorage.setItem('bw-song-page-v2', 'off');
  show();
  fireEvent.click(screen.getByRole('button', { name: 'Editor' }));
  const editor = await screen.findByTestId('song-editor');
  expect(editor.textContent).toContain('Easy');
  expect(editor.textContent).toContain('Expert');
  expect(editor.querySelector('[data-editor-tabs]')).toBeNull();
});

it('on: the one editor, from the song’s Options', async () => {
  localStorage.setItem('bw-song-page-v2', 'on');
  localStorage.setItem('bw-song-menus', JSON.stringify({ opened: 0, songs: [] }));
  show();
  fireEvent.click(screen.getAllByRole('button', { name: 'Options', hidden: true })[0]);
  fireEvent.click(await screen.findByRole('button', { name: /^Edit song/ }));
  await waitFor(() => expect(screen.getByTestId('song-editor').querySelector('[data-editor-tabs]')).toBeTruthy());
  const editor = screen.getByTestId('song-editor');
  expect(editor.textContent).not.toContain('Expert');
  expect([...editor.querySelectorAll('[role="tab"]')].map((x) => x.textContent)).toEqual(['Details', 'Lyrics & chords', 'Chart']);
});
