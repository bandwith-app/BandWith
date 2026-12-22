/**
 * A notification tapped while a song is read or practised opened its page behind the reader
 * (12-21, found merging the navigation model with Practice's own player, case 47): nothing seemed
 * to happen. The reader closes, as the other layers of a screen do; the music goes on in the
 * mini player.
 *
 * Why it escaped: the navigation tests asked if the page was there, not if it could be seen.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: null })) })) } }));

import { LyricsViewer } from '../LyricsViewer';
import { closeLyrics, currentLyricsDoc, openLyrics } from '@/lib/lyrics';
import { emitNavigate } from '@/app/nav/useNav';

afterEach(() => {
  act(() => closeLyrics());
  cleanup();
});

describe('the reader and a page opened from elsewhere', () => {
  it('closes when a notification or a menu item opens a page', () => {
    render(<LyricsViewer />);
    act(() => openLyrics({ title: 'Ferry Lights', artist: 'Theo Castellan', lyrics: 'Ferry lights across the water' }));
    expect(screen.getByText('Ferry lights across the water')).toBeTruthy();
    act(() => emitNavigate('Chat'));
    expect(currentLyricsDoc()).toBeNull();
  });
});
