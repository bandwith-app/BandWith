import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { chordFits } from '../ChordChart';
import { ChordChartPage } from '../ChordChartPage';
import { LyricsText, useLyricsSize } from '../LyricsViewer';
import type { SongChart } from '@/lib/ireal';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const chart = (...bars: object[]) => ({ sections: [{ label: 'A', bars }] }) as unknown as SongChart;

describe('the song page draws', () => {
  it('a chart at one size: the bar with the least room decides for all', () => {
    const plain = chordFits('D', { chords: ['D'] });
    const beside = chordFits('G', { chords: ['G'], repeatStart: true });
    const long = chordFits('F#m7b5', { chords: ['F#m7b5'] });
    expect(beside).toBeLessThan(plain);
    expect(long).toBeLessThan(beside);
    const drawn = renderPage(chart({ chords: ['G'], repeatStart: true }, { chords: ['D'] }, { chords: ['Em'] }));
    expect(drawn.getAttribute('data-chart-size')).toBe('24');
  });
  const renderPage = (c: SongChart) => render(<ChordChartPage chart={c} size={24} />).container.querySelector<HTMLElement>('[data-chart-size]')!;

  it('the lyrics on whole pixels, so the words of a line share one baseline', () => {
    const { container } = render(<LyricsText whole lyrics={'## Verse 1\n[G]Coat on the [D]hook'} size={24} />);
    const box = container.querySelector('section')!.parentElement!;
    // 24 × 1.45 = 34.8 and 24 × 0.62 × 1.3 = 19.3: neither is a whole pixel.
    expect(box.style.lineHeight).toBe('35px');
    expect(box.style.getPropertyValue('--bw-chord-line')).toBe('19px');
  });
  it('the other readers keep their own line height', () => {
    const { container } = render(<LyricsText lyrics={'## Verse 1\n[G]Coat on the [D]hook'} size={24} />);
    const box = container.querySelector('section')!.parentElement!;
    expect(box.style.lineHeight).toBe('1.45');
    expect(box.style.getPropertyValue('--bw-chord-line')).toBe('');
  });

  it('bigger and smaller start from the size on screen', () => {
    const { result } = renderHook(() => useLyricsSize());
    expect(result.current.size).toBe(24);
    // The chart had fitted itself at 31: smaller is just under it, not under the 24 kept for the words.
    act(() => result.current.step(-1, 31));
    expect(result.current.size).toBeLessThan(31);
    expect(result.current.size).toBeGreaterThan(24);
    act(() => result.current.step(1, 31));
    expect(result.current.size).toBeGreaterThan(31);
  });
  it('and without one, step by step as before', () => {
    const { result } = renderHook(() => useLyricsSize());
    act(() => result.current.step(1));
    const up = result.current.size;
    expect(up).toBeGreaterThan(24);
    act(() => result.current.step(-1));
    expect(result.current.size).toBe(24);
  });
});
