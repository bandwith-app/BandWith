/**
 * Repertoire on a tablet on its side and a computer (owner, Dec 27): the list, and beside it always a song or
 * a setlist: the one being learned first. Shown by itself it plays nothing, takes no focus, is no step of Back.
 */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => {
  const ctx = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static', members: [] }, bands: [{ id: 'band-1', name: 'Velvet Static' }], isAdmin: true });
  return { useBand: ctx, useOptionalBand: ctx };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn(), light: vi.fn() } }));
vi.mock('@/lib/services/personalLayer', async (orig) => ({ ...(await orig<typeof import('@/lib/services/personalLayer')>()), usePersonalLayer: () => ({ notes: [], files: [] }) }));
vi.mock('@/lib/services/practiceTiming', () => ({ loadPracticeTiming: vi.fn(async () => null) }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({ ...(await orig<object>()), useHubShell: () => 'rail' }));
const song = (id: string, title: string, status = 'ready') => ({ id, band_id: 'band-1', title, artist: 'Hudson Line', key: 'G', bpm: 100, duration_seconds: 200, status, genre: null, lyrics: `## Verse\n[G]${title} words` });
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlist: vi.fn(), getSetlists: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  ...svc,
  getSongUsage: vi.fn(async () => null),
  getBandGenres: vi.fn(async () => ({ data: [], error: null })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(), createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(), replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';
import { practiceSession } from '@/lib/practiceSession';
import { handleBackFromStack } from '@/lib/backStack';

vi.setConfig({ testTimeout: 20_000 });
const songs = [song('s1', 'Superstition'), song('s2', 'Ferry Lights'), song('s3', 'Valerie', 'learning')];
beforeEach(() => {
  localStorage.setItem('bw-song-page-v2', 'on');
  svc.getSongs.mockResolvedValue({ data: songs, error: null });
  svc.getSetlists.mockResolvedValue({ data: [{ id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 1 }, { id: 'sl-2', band_id: 'band-1', name: 'Wedding set', song_count: 1 }], error: null });
  svc.getSetlist.mockImplementation(async (id: string) => ({
    data: { id, band_id: 'band-1', name: id === 'sl-1' ? 'Rooftop set' : 'Wedding set', songs: [{ id: `ss-${id}`, setlist_id: id, song_id: 's2', position: 0, set_number: 1, key: null, song: songs[1] }] },
    error: null,
  }));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
const beside = () => [...document.querySelectorAll<HTMLElement>('[data-bw-beside]')];
const marked = () => document.querySelector('.bw-hub-list [aria-current="true"]')?.textContent ?? '';
const shows = (words: string) => waitFor(() => expect(beside().map((b) => b.textContent).join()).toContain(words));

it('the song being learned first; it doesn’t play, take the focus or add a step of Back', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  expect(marked()).toContain('Valerie');
  expect(beside()[0].contains(document.activeElement)).toBe(false);
  expect(practiceSession()).toBeNull();
  expect(handleBackFromStack()).toBe(false);
});

it('one list: those being learned come first and say so, with no heading that costs a row', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  const rows = [...document.querySelectorAll<HTMLElement>('.bw-hub-list [data-hub-row]')];
  expect(rows.map((r) => r.textContent!.match(/Valerie|Ferry Lights|Superstition/)![0])).toEqual(['Valerie', 'Superstition', 'Ferry Lights']);
  expect(rows[0].textContent).toContain('Learning');
  expect(new Set(rows.map((r) => r.closest('ul'))).size).toBe(1);
  expect(document.querySelectorAll('.bw-hub-list h2, .bw-hub-list h3')).toHaveLength(0);
});

it('another song takes its place, and Back still leaves the page', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  await shows('Valerie words');
  fireEvent.click(screen.getAllByText('Superstition')[0]);
  await shows('Superstition words');
  await waitFor(() => expect(beside()).toHaveLength(1));
  expect(marked()).toContain('Superstition');
  expect(handleBackFromStack()).toBe(false);
});

it('Setlists: the first is open; another takes its place', async () => {
  render(<SetlistManagerView onClose={() => {}} />);
  fireEvent.click(await screen.findByRole('tab', { name: /^Setlists/ }));
  await shows('Rooftop set');
  expect(marked()).toContain('Rooftop set');
  fireEvent.click(screen.getByText('Wedding set'));
  await waitFor(() => expect(beside()).toHaveLength(1));
  await shows('Wedding set');
});

it('no songs yet: nothing beside the page', async () => {
  svc.getSongs.mockResolvedValue({ data: [], error: null });
  render(<SetlistManagerView onClose={() => {}} />);
  await screen.findByText('No songs in library');
  expect(beside()).toHaveLength(0);
});
