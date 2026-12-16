import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

// First-time musician walkthrough: "Manual" and "Add & select" said nothing.
// The source chips read "From library" / "Type it in", and the new-song
// button says it saves the song and adds it here. Made-up band (New York).

vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'band-1', name: 'Hudson Line' }, isAdmin: true }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(async () => ({ data: [{ id: 'song-1', band_id: 'band-1', title: 'Empire State of Mind', artist: 'Jay-Z', status: 'ready' }], error: null })),
  createSong: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SongPicker } from '../SongPicker';

afterEach(cleanup);

describe('SongPicker labels', () => {
  it('"Type it in" opens the new-song form, saved with "Save & add"', async () => {
    render(<SongPicker isOpen onClose={() => {}} onSelect={() => {}} />);
    await screen.findByText('Empire State of Mind');
    expect(screen.queryByRole('button', { name: 'Manual' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Type it in' }));
    expect(await screen.findByRole('button', { name: /save & add/i })).toBeTruthy();
    expect(screen.queryByText('Add & select')).toBeNull();
  });
});
