/**
 * Codex audit 12-17 (03 #8): pasted lyrics have no title. The importer closed
 * and onboarding dropped them without a word. Now the custom-song form opens
 * with the lyrics kept, asking for the title.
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
const LYRICS = 'Down on Houston, the lights come on\nWe play till the morning, and then we are gone';
vi.mock('@/app/components/rehearsal/ChordImportSheet', () => ({
  ChordImportSheet: ({ open, onPick }: { open: boolean; onPick: (s: unknown) => void }) =>
    open ? (
      <button type="button" onClick={() => onPick({ title: '', lyrics: LYRICS })}>
        use these lyrics
      </button>
    ) : null,
}));

import { AddSongs } from '../AddSongs';

beforeEach(() => {
  ob.addSong.mockClear();
});
afterEach(cleanup);

describe('onboarding: lyrics without a title', () => {
  it('are kept: the form asks for a title, and the song is added with them', () => {
    render(<AddSongs onBack={() => {}} onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.click(screen.getByRole('button', { name: /iReal Pro/i }));
    fireEvent.click(screen.getByRole('button', { name: 'use these lyrics' }));
    expect(ob.addSong).not.toHaveBeenCalled();
    expect(screen.getByText('Give these lyrics a song title.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/song title/i), { target: { value: 'Houston Street' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add song' }));
    expect(ob.addSong).toHaveBeenCalledWith(expect.objectContaining({ title: 'Houston Street', lyrics: LYRICS, source: 'import' }));
  });
});
