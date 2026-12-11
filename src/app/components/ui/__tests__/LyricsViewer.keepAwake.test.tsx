import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// Partner, 12-11: the phone's screen went off while practising from the lyrics.
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { LyricsViewer } from '../LyricsViewer';
import { closeLyrics, openLyrics } from '@/lib/lyrics';

const awake = () => document.documentElement.dataset.bwKeepAwake === '1';
afterEach(() => {
  cleanup();
  act(() => closeLyrics());
});

describe('the screen while reading or practising', () => {
  it('stays on while the lyrics are open, and may sleep again after', () => {
    render(<LyricsViewer />);
    expect(awake()).toBe(false);
    act(() => openLyrics({ title: 'Harlem Nocturne', lyrics: 'Deep in the night' }));
    expect(awake()).toBe(true);
    act(() => closeLyrics());
    expect(awake()).toBe(false);
  });
});
