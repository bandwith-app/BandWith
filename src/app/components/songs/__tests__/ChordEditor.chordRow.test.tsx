import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

// A line of chords only (an intro): each chord is its own target, the bar
// lines and "x2" are not words, and an edit keeps them (11-30, #391 follow-up).
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', members: [] } }) }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/services/vocalParts', () => ({
  fetchSongVocalParts: vi.fn(async () => ({})),
  fetchSetlistVocalParts: vi.fn(async () => ({})),
  saveSongVocalParts: vi.fn(async () => ({ error: null })),
  saveSetlistVocalParts: vi.fn(async () => ({ error: null })),
}));
const row = { id: 's1', band_id: 'b1', title: 'Hudson Line', key: 'A', lyrics: '# Intro\n♪ [A] [E/A]  [D] | [E]  x2\n\n# Verse\n[C]Hello [G]again', chord_chart: null };
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: row, error: null }), maybeSingle: async () => ({ data: row, error: null }) }) }),
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
    rpc: vi.fn(async () => ({ data: null, error: null })),
  },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn() }));

import { ChordEditor, openChordEditor, closeChordEditor } from '../ChordEditor';

afterEach(() => {
  act(() => closeChordEditor());
  cleanup();
});

const open = async () => {
  render(<ChordEditor />);
  act(() => openChordEditor('s1'));
  await screen.findByRole('button', { name: /^again/ });
  return screen.getByRole('group', { name: 'Line of chords' });
};
const rowChords = () =>
  within(screen.getByRole('group', { name: 'Line of chords' }))
    .getAllByRole('button')
    .filter((b) => b.dataset.chord !== undefined)
    .map((b) => b.textContent);
const pick = (chord: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Chords of the song' })).getByRole('button', { name: chord }));

describe('a line of chords only in the chord editor', () => {
  it('shows its chords, with no "♪", "|" or "x2" to tap as words', async () => {
    const g = await open();
    expect(rowChords()).toEqual(['A', 'E/A', 'D', 'E']);
    expect(g.querySelectorAll('[data-bar]')).toHaveLength(1);
    expect(g).toHaveTextContent('x2');
    for (const name of ['♪', '|', 'x2']) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('changes just the chord tapped', async () => {
    const g = await open();
    fireEvent.click(within(g).getByRole('button', { name: 'D' }));
    pick('G');
    expect(rowChords()).toEqual(['A', 'E/A', 'G', 'E']);
  });

  it('removes just the chord tapped, the bar line and x2 stay', async () => {
    const g = await open();
    fireEvent.click(within(g).getByRole('button', { name: 'E/A' }));
    fireEvent.click(screen.getByRole('button', { name: 'No chord' }));
    expect(rowChords()).toEqual(['A', 'D', 'E']);
    expect(screen.getByRole('group', { name: 'Line of chords' }).querySelectorAll('[data-bar]')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Line of chords' })).toHaveTextContent('x2');
  });

  it('adds a chord at the end of the row', async () => {
    const g = await open();
    fireEvent.click(within(g).getByRole('button', { name: 'Add a chord to this line' }));
    pick('C');
    expect(rowChords()).toEqual(['A', 'E/A', 'D', 'E', 'C']);
  });
});
