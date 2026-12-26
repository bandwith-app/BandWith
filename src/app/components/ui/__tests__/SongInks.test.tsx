// The band's colors on a song as it is read (Repertoire 2.0, block 15): on their words and chords, none moved.
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { withTints, type BandMarks } from '@/lib/songPage/bandMarks';
import { keepBandMarks } from '@/lib/songPage/prefs';
import { SONG_PAGE_V2_DEVICE_KEY } from '@/lib/songPageV2';
import { SongBody } from '../SongViews';

const WORDS = '# Verse 1\n[C]Paper la[F]mps on [G]Lantern Street\n{v2}Playing half{/v2} of every song';
const marks = withTints(null, WORDS, [{ l: 1, w: 1, c: 'blue' }, { l: 1, w: 3, k: 'wine' }, { l: 2, w: 1, c: 'green' }, { l: 2, w: 2, c: 'violet' }]);
const draw = (m: BandMarks | null, view: 'lyrics' | 'chords' | 'structure' = 'chords', song: object = {}) => render(<SongBody page song={{ lyrics: WORDS, marks: m, ...song }} view={view} size={20} />);
const inked = () => [...document.querySelectorAll<HTMLElement>('[data-ink]')].map((e) => [e.textContent, e.style.getPropertyValue('--ink')]);
const line = (at: string) => document.querySelector(`[data-line="${at}"]`)!.textContent;

beforeEach(() => localStorage.setItem(SONG_PAGE_V2_DEVICE_KEY, 'on'));
afterEach(() => localStorage.clear());

describe('the band’s colors', () => {
  it('on their words, also one cut by a chord and one after another style; every word as written', () => {
    const { unmount } = draw(null);
    const plain = [line('0:0'), line('0:1')];
    unmount();
    draw(marks);
    expect(inked()).toEqual([['la', 'var(--ink-blue)'], ['mps', 'var(--ink-blue)'], ['half', 'var(--ink-green)'], ['of', 'var(--ink-violet)']]);
    expect([line('0:0'), line('0:1')]).toEqual(plain);
  });
  it('without the chords: the same words', () => {
    draw(marks, 'lyrics');
    expect(inked().map(([w]) => w)).toEqual(['lamps', 'half', 'of']);
  });
  it('a chord’s own, and the one for all of them', () => {
    draw({ ...marks, inks: { chords: 'olive', v2: 'teal' } });
    const root = document.querySelector<HTMLElement>('[data-inked]')!;
    expect(root.style.getPropertyValue('--chord-ink')).toBe('var(--ink-olive)');
    expect(root.style.getPropertyValue('--voice-v2')).toBe('var(--ink-teal)');
    const own = [...document.querySelectorAll<HTMLElement>('[data-chord]')].map((e) => e.style.getPropertyValue('--chord-ink'));
    expect(own).toEqual(['', '', 'var(--ink-wine)']);
  });
  it('on a chart, its chords', () => {
    const chart = { v: 1, source: 'ireal', title: 'x', sections: [{ label: 'Verse 1', bars: [{ chords: ['C'] }] }] } as unknown as SongChart;
    draw({ inks: { chords: 'olive' } }, 'structure', { chart });
    expect(document.querySelector<HTMLElement>('[data-inked]')!.style.getPropertyValue('--chord-ink')).toBe('var(--ink-olive)');
  });
  it('"Band marks" off: none', () => {
    draw({ ...marks, inks: { chords: 'olive' } });
    act(() => keepBandMarks(false));
    expect(inked()).toEqual([]);
    expect(document.querySelector('[data-inked]')).toBeNull();
  });
  it('a word that isn’t there any more colors no other', () => {
    draw(marks, 'chords', { lyrics: '# Verse 1\nSomething else altogether' });
    expect(inked()).toEqual([]);
  });
});
