/**
 * P5 (28 Nov): onboarding's song search looks in the built-in list (it only
 * knew six popular songs); a pick is added with artist, genre and duration
 * and marked as picked from the list.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { onboardingSongSource } from '@/lib/OnboardingContext';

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

describe('onboarding: Build your repertoire', () => {
  it('search finds songs from the built-in list; a tap adds one marked catalog', async () => {
    render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
    fireEvent.change(screen.getByLabelText('Search songs'), { target: { value: 'crazy in lo' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Crazy in Love by Beyoncé' }));
    expect(ob.addSong).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Crazy in Love', artist: 'Beyoncé', genre: 'R&B', duration: 236, source: 'catalog' }),
    );
  });

  it('a popular song is marked catalog too', () => {
    render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Superstition by Stevie Wonder' }));
    expect(ob.addSong).toHaveBeenCalledWith(expect.objectContaining({ title: 'Superstition', source: 'catalog' }));
  });

  it('songs.source for each way in', () => {
    expect(onboardingSongSource('catalog')).toBe('catalog');
    expect(onboardingSongSource('import')).toBe('import');
    expect(onboardingSongSource('spotify')).toBe('import');
    expect(onboardingSongSource('manual')).toBe('manual');
    expect(onboardingSongSource(undefined)).toBe('manual');
  });
});
