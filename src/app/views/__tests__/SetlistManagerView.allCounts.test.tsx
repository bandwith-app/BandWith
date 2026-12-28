/**
 * Walk 3-T T1: "All" bands with no signal and a band never kept on this device: the Songs and
 * Setlists tabs and the line under the title carry no number (never a 0, never part of one).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

const band = vi.hoisted(() => ({ now: { id: 'vs', name: 'Velvet Static' } }));
vi.mock('@/lib/BandContext', () => {
  const useBand = () => ({ selectedBand: band.now, bands: [band.now], isAdmin: true });
  return { useBand, useOptionalBand: useBand };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn(), notifySongUpdated: vi.fn() }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: null, error: new TypeError('Failed to fetch') })),
  getSetlists: vi.fn(async () => ({ data: null, error: new TypeError('Failed to fetch') })),
  getSetlist: vi.fn(), createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
}));
vi.mock('@/lib/offline/repertoire', async (orig) => ({ ...(await orig<object>()), keepRepertoire: vi.fn(async () => {}), readRepertoire: vi.fn(async () => null) }));
vi.mock('@/app/components/songs/QuickAddSong', () => ({ AddSongSheet: () => null }));
const places = vi.hoisted(() => ({ lists: {} as Record<string, unknown>, mineState: 'failed' }));
vi.mock('@/app/components/mysongs/RepertoirePlaces', async (orig) => ({
  ...(await orig<object>()),
  useRepertoirePlace: () => ({
    place: 'all', band: { id: 'vs', name: 'Velvet Static' }, bands: [{ id: 'vs', name: 'Velvet Static' }], openBand: { id: 'vs', name: 'Velvet Static' }, canAll: true, mineId: null,
    go: vi.fn(), open: null, links: [], lists: places.lists, one: [], readAll: vi.fn(), others: [], othersState: 'read', mineState: places.mineState,
    hide: vi.fn(), gone: new Set<string>(), nameOf: () => 'Velvet Static', refresh: vi.fn(), failed: false, retry: vi.fn(),
  }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SetlistManagerView } from '../SetlistManagerView';

afterEach(cleanup);

describe('All bands, with what could not be read', () => {
  it.each([null, 'top'])('has no number on Songs and Setlists (%s)', async () => {
    places.lists = { vs: 'failed' };
    places.mineState = 'failed';
    render(<SetlistManagerView onClose={() => {}} />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((x) => x.textContent).join(' ')).not.toMatch(/\d/);
  });

  it('counts what was all read', async () => {
    places.lists = { vs: { songs: [], setlists: [] } };
    places.mineState = 'read';
    render(<SetlistManagerView onClose={() => {}} />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((x) => x.textContent).join(' ')).toMatch(/0/);
  });
});
