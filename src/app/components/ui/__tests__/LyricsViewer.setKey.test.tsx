/** A setlist practiced in the reader: its own key for the song (330), then mine, on the words and on the control. */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: null })) })) } }));

import { LyricsViewer } from '../LyricsViewer';
import { closeLyrics, openLyrics } from '@/lib/lyrics';
import { practiceDocOf } from '@/lib/practiceSession';

afterEach(() => {
  act(() => closeLyrics());
  cleanup();
  localStorage.clear();
});

it('reads the song in the setlist’s key, and mine from there', () => {
  render(<LyricsViewer />);
  act(() => openLyrics(practiceDocOf({ id: 's1', title: 'Paper Boats', key: 'C', setKey: 'D', lyrics: '[C]Paper boats on the [F]river' } as never, { view: 'chords' })));
  const text = () => document.body.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
  expect(text()).toMatch(/D Paper boats on the G river/);
  expect(screen.getByRole('group', { name: 'Transpose' })).toHaveTextContent('D+2');
  fireEvent.click(screen.getByRole('button', { name: 'Transpose up a semitone' }));
  expect(text()).toMatch(/E ♭ Paper boats on the A ♭ river|E♭ Paper boats on the A♭ river/);
  expect(screen.getByRole('group', { name: 'Transpose' })).toHaveTextContent('+3');
});
