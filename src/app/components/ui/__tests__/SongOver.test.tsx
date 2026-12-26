import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { withSigns } from '@/lib/songPage/bandMarks';
import { keepBandMarks } from '@/lib/songPage/prefs';
import { SONG_PAGE_V2_DEVICE_KEY } from '@/lib/songPageV2';
import { SongOverScope, useSongOver } from '../SongOver';
import { spotsOf } from '@/lib/songPage/drawnWords';
import { SongBody } from '../SongViews';

const WORDS = '# Verse 1\n[C]Paper lamps on [G]Lantern Street\n{v2}Playing half of every song{/v2}\n\n# Chorus\n[F]Hold on [G]to me';
const marks = withSigns({ names: { v2: 'Theo' } }, WORDS, [{ l: 0, w: -1, t: 'Bass only' }, { l: 1, w: 3, t: 'Stop' }, { l: 2, w: 1, t: 'brushes', hold: true }]);
const chart = { v: 1, source: 'ireal', title: 'x', sections: [{ label: 'Intro', bars: [{ chords: ['C'] }, { chords: ['C'], cue: 'Soft' }] }, { label: 'Verse 1', bars: [{ chords: ['C'], cue: 'Stop' }, { chords: ['G'], fermata: true }] }] } as unknown as SongChart;
const cues = () => [...document.querySelectorAll('[data-cue]')].map((x) => x.textContent);
const draw = (song: object, view: 'lyrics' | 'chords' | 'structure' = 'chords') => render(<SongBody page song={{ lyrics: WORDS, ...song }} view={view} size={20} />);

beforeEach(() => localStorage.setItem(SONG_PAGE_V2_DEVICE_KEY, 'on'));
afterEach(() => localStorage.clear());

describe('the band’s signs over a song', () => {
  it('on their words and beside the section’s name; the words are as written', () => {
    draw({ marks });
    expect(cues().sort()).toEqual(['Bass only', 'Stop', 'brushes · Hold'].sort());
    expect(document.querySelector('[data-line="0:1"]')!.textContent).toBe('Playing half of every song');
    expect(document.querySelector('[data-song-over]')!.className).toContain('pointer-events-none');
    // The room made for a sign is there when it is measured, with Reduce Motion too (index.css).
    expect(document.querySelector('[data-line="0:1"]')!.closest('[data-measured]')).toBe(document.querySelector('[data-song-over]')!.parentElement);
  });
  it('with a chart: its signs on the words it is played on, and how long the part nobody sings is', () => {
    draw({ chart });
    expect(document.querySelector('[data-wait]')).toHaveTextContent('Intro · 2 barsbar 2: Soft');
    expect(cues()).toContain('Stop');
    expect(cues()).toContain('Hold');
  });
  it('on the chart: on its bars, once', () => {
    draw({ chart }, 'structure');
    expect(cues()).toEqual(['Soft', 'Stop']);
  });
  it('"Band marks" off: the words alone; the chart keeps its own fermata', () => {
    const { unmount } = draw({ marks, chart });
    expect(cues().length).toBeGreaterThan(0);
    expect(document.querySelector('.bw-voice-v2')).toBeTruthy();
    act(() => keepBandMarks(false));
    expect(cues()).toEqual([]);
    expect(document.querySelector('.bw-voice-v2')).toBeNull();
    unmount();
    draw({ marks, chart }, 'structure');
    expect(cues()).toEqual([]);
    expect(document.querySelector('[data-symbol="fermata"]')).toBeTruthy();
  });
  it('with no chart, on the boxes made from the words: beside the section, over its chord, gone with "Band marks"', () => {
    draw({ marks }, 'structure');
    expect(cues()).toEqual(['Bass only', 'Stop · brushes · Hold']);
    expect(document.querySelector('[data-cell="0:1"]')!.parentElement).toHaveTextContent('Stop · brushes · Hold');
    expect(document.querySelector('[data-cell="0:0"]')!.parentElement!.querySelector('[data-cue]')).toBeNull();
    act(() => keepBandMarks(false));
    expect(cues()).toEqual([]);
  });
  it('the legend says what the band calls its styles', () => {
    draw({ marks });
    expect(document.querySelector('[data-voice-legend]')).toHaveTextContent('Theo');
    expect(screen.queryByText('2nd voice')).toBeNull();
  });
  it('without the new page nothing is added', () => {
    localStorage.setItem(SONG_PAGE_V2_DEVICE_KEY, 'off');
    draw({ marks });
    expect(cues()).toEqual([]);
    expect(screen.getByText('2nd voice')).toBeInTheDocument();
  });
  it('a sign whose word is gone isn’t shown on another', () => {
    draw({ marks: withSigns(null, WORDS, [{ l: 1, w: 3, t: 'Stop' }]), lyrics: '# Verse 1\nSomething else altogether' });
    expect(cues()).toEqual([]);
  });
});

it('a song with no chart: its boxes of chords can be written on too, never taken for the bars of a chart', () => {
  const Here = () => {
    const at = useSongOver();
    return <span data-testid="pencil">{at ? `${at.view} ${spotsOf(at.root, at.lyrics).map((s) => s.a).join(' ')}` : ''}</span>;
  };
  render(<SongOverScope over={<Here />}><SongBody page song={{ lyrics: WORDS }} view="structure" size={20} /></SongOverScope>);
  expect(screen.getByTestId('pencil')).toHaveTextContent('chart c|800:0 c|800:1 c|801:0 c|801:1');
});

it('scrolled to the end of a song, a sign stays on its place: making room for it can move the page', () => {
  // While no line has the room for its sign the song is shorter, and the end of the page pulls it down 40 px.
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = document.querySelector<HTMLElement>('[data-lyric-section]')?.style.paddingTop ? 0 : 40;
    return new DOMRect(0, this.matches('[data-lyric-section]') ? top + 100 : top, 300, 50);
  });
  draw({ chart });
  expect(document.querySelector<HTMLElement>('[data-wait]')!.style.top).toBe('100px');
  rect.mockRestore();
});

it('what is written over the song shares its layer, after the signs', () => {
  const Pencil = () => {
    const at = useSongOver();
    return <span data-testid="pencil">{`${at?.view} ${at?.lyrics.slice(0, 9)} ${at?.root.hasAttribute('style')}`}</span>;
  };
  render(<SongOverScope over={<Pencil />}><SongBody page song={{ lyrics: WORDS, marks }} view="chords" size={20} /></SongOverScope>);
  expect(screen.getByTestId('pencil')).toHaveTextContent('words # Verse 1 true');
  const layer = screen.getByTestId('pencil').parentElement!;
  expect(layer).toHaveAttribute('data-song-over', 'words');
  expect(layer.lastElementChild).toBe(screen.getByTestId('pencil'));
});
