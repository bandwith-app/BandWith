/**
 * UX review 12-15: onboarding's "Add custom song" had one Duration field with
 * a number pad (no ":" key), so "330" was saved as 330 s = 5:30, and a key
 * list with no flats or sharps (no Bb, Eb, F#). Now: minutes : seconds, and
 * the 24 keys of the song form.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

const ob = vi.hoisted(() => ({ addSong: vi.fn() }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ songs: [], addSong: ob.addSong, removeSong: vi.fn(), addSongs: vi.fn(), path: 'creator' }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

import { AddSongs } from '../AddSongs';

afterEach(cleanup);

const openSheet = () => {
  render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /add song/i }));
};

describe('onboarding: Add custom song', () => {
  it('3 min 30 sec is saved as 3:30 (210 s), not 330 s', () => {
    openSheet();
    fireEvent.change(screen.getByPlaceholderText('Enter song title'), { target: { value: 'Brooklyn Nights' } });
    // One box, typed on a phone keypad with no colon: "330" is 3:30.
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '330' } });
    fireEvent.change(screen.getByLabelText('Key'), { target: { value: 'Bb' } });
    const adds = screen.getAllByRole('button', { name: /add song/i });
    const add = adds[adds.length - 1];
    fireEvent.click(add);
    expect(ob.addSong).toHaveBeenCalledWith(expect.objectContaining({ title: 'Brooklyn Nights', duration: 210, key: 'Bb' }));
  });

  it('the key list has flats and sharps, major and minor', () => {
    openSheet();
    const key = screen.getByLabelText('Key');
    // Shown as written, both spellings of the black keys.
    for (const name of ['Bb', 'A#', 'Eb', 'F#', 'Gb', 'Ab', 'C#m', 'F#m', 'Bbm']) {
      expect(within(key).getByRole('option', { name })).toBeTruthy();
    }
  });
});
