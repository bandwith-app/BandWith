/**
 * Case 46 review (M9): Score is a view of the one song that has it. Picking
 * it is not kept as the view for every song of this device, and a song with
 * no score falls back to lyrics first.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { resolveView } from '../songFormat';
import { useSongViewPreference } from '@/app/components/ui/SongViews';

afterEach(() => localStorage.clear());

describe('46 the score view is not a device-wide choice', () => {
  it('a song without a score asked for the score shows lyrics first', () => {
    expect(resolveView('score', { lyrics: 'Ferry lights across the water' })).toBe('lyrics');
  });

  it('picking Score is not stored for the next song', () => {
    const { result } = renderHook(() => useSongViewPreference());
    act(() => result.current[1]('score'));
    expect(localStorage.getItem('bw-song-view')).toBeNull();
    act(() => result.current[1]('chords'));
    expect(localStorage.getItem('bw-song-view')).toBe('chords');
  });

  it('“Songs open on: Score” holds in Live too: on songs with pages, and the others keep the view of their text', () => {
    localStorage.setItem('bw-song-page-v2', 'on');
    localStorage.setItem('bw-song-opens', 'score');
    localStorage.setItem('bw-song-view', 'chords');
    const { result, rerender } = renderHook(({ paper }: { paper: string | null }) => useSongViewPreference(null, paper), { initialProps: { paper: 'sb://a.pdf' as string | null } });
    expect(result.current[0]).toBe('score');
    rerender({ paper: null });
    expect(result.current[0]).toBe('chords');
    rerender({ paper: 'sb://b.pdf' });
    expect(result.current[0]).toBe('score');
    // The words picked here: these songs stay on them while they go by.
    act(() => result.current[1]('lyrics'));
    expect(result.current[0]).toBe('lyrics');
    expect(localStorage.getItem('bw-song-opens')).toBe('score');
  });

  it('Score picked in Live: the next song without one goes back to the chords it was read with', () => {
    localStorage.setItem('bw-song-view', 'chords');
    const { result, rerender } = renderHook(({ paper }: { paper: string | null }) => useSongViewPreference(null, paper), { initialProps: { paper: 'sb://a.pdf' as string | null } });
    act(() => result.current[1]('score'));
    expect(result.current[0]).toBe('score');
    rerender({ paper: null });
    expect(result.current[0]).toBe('chords');
  });
});
