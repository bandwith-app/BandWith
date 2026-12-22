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
});
