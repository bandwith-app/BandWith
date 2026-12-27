/**
 * P5 (28 Nov): an empty library no longer offers "Load 700+ songs" (it put
 * 716 rows in the band's repertoire). Add a song or import your own list.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: { id: 'band-1', name: 'Velvet Static' }, isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [], error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
  getSetlist: vi.fn(async () => ({ data: null, error: null })),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

afterEach(cleanup);

describe('empty library', () => {
  it('offers Add song, at the foot, and Import list, not the 700-song load', async () => {
    render(<SetlistManagerView onClose={() => {}} />);
    const add = await screen.findByRole('button', { name: /^add song$/i });
    expect(screen.getAllByRole('button', { name: /^add song$/i })).toHaveLength(1);
    expect(add.closest('[data-empty-state]')).toBeNull();
    expect(screen.getByRole('button', { name: /import list/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /700/ })).toBeNull();
    expect(screen.queryByText(/curated repertoire/i)).toBeNull();
  });
});
