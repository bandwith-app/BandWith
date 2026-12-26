// Chord shapes for who reads (Repertoire 2.0, block 15): the row the band shows, the one a person turns on, a tap on a chord.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SongBody } from '@/app/components/ui/SongViews';
import { TransposeProvider } from '@/app/components/ui/Transpose';
import type { SongChart } from '@/lib/ireal';
import type { SongView } from '@/lib/songFormat';
import { keepBandMarks, keepGuitarChords } from '@/lib/songPage/prefs';
import { PencilInHand } from '@/lib/songPage/pencilInHand';
import { SONG_PAGE_V2_DEVICE_KEY } from '@/lib/songPageV2';
import { SongShapes } from '../SongShapes';

const LYRICS = '# Verse\n[C]Paper lamps on [G/B]Lantern Street\n[C]Playing [Am]slow';
const page = vi.fn();
const draw = ({ marks = {}, view = 'chords' as SongView, semitones = 0, off = false, beside = false, lyrics = LYRICS, chart = undefined as SongChart | undefined } = {}) => {
  const song = { lyrics, marks, chart };
  return render(
    <TransposeProvider semitones={semitones} songKey="C">
      <div onClick={page}>
        <SongShapes content={song} view={view} beside={beside} off={off}>
          <SongBody page song={song} view={view} size={20} />
        </SongShapes>
      </div>
    </TransposeProvider>,
  );
};
const row = () => [...document.querySelectorAll('[data-shapes-row] [data-shape]')].map((e) => e.getAttribute('data-shape'));
const one = () => document.querySelector('[data-one-shape]');
const chord = (n: number) => document.querySelectorAll<HTMLElement>('[data-line] .bw-chord')[n];

beforeEach(() => localStorage.setItem(SONG_PAGE_V2_DEVICE_KEY, 'on'));
afterEach(() => {
  localStorage.clear();
  page.mockClear();
});

describe('the shapes of a song', () => {
  it('nobody asked: none', () => {
    draw();
    expect(row()).toEqual([]);
  });
  it('the band shows them: each chord once, with the shape the band chose', () => {
    draw({ marks: { showShapes: true, shapes: { C: 'x35553' } } });
    expect(row()).toHaveLength(3);
    expect(row()[0]).toBe('x35553');
  });
  it('one person turns them on, and off again', () => {
    draw();
    act(() => keepGuitarChords(true));
    expect(row()).toHaveLength(3);
    act(() => keepGuitarChords(false));
    expect(row()).toEqual([]);
  });
  it('"Band marks" off puts away the band’s, not one’s own', () => {
    draw({ marks: { showShapes: true } });
    act(() => keepBandMarks(false));
    expect(row()).toEqual([]);
    act(() => keepGuitarChords(true));
    expect(row()).toHaveLength(3);
  });
  it('without the chords over the words: none', () => {
    draw({ marks: { showShapes: true }, view: 'lyrics' });
    expect(row()).toEqual([]);
  });
  it('in another key: the app’s own for the new chords', () => {
    draw({ marks: { showShapes: true, shapes: { C: 'x35553' } }, semitones: 2 });
    expect(row()).toHaveLength(3);
    expect(row()).not.toContain('x35553');
    expect(row()[0]).toBe('xx0232');
  });
});

describe('a tap on a chord', () => {
  it('shows its shape and leaves the page alone; the next tap puts it away and does nothing else', () => {
    draw({ marks: { shapes: { C: 'x35553' } } });
    fireEvent.click(chord(0));
    expect(one()!.querySelector('[data-shape]')!.getAttribute('data-shape')).toBe('x35553');
    expect(page).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector('[data-line="0:1"]')!);
    expect(one()).toBeNull();
    expect(page).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector('[data-line="0:1"]')!);
    expect(page).toHaveBeenCalledTimes(1);
  });
  it('another chord: that one; the same again: away', () => {
    draw();
    fireEvent.click(chord(0));
    fireEvent.click(chord(1));
    expect(one()).toHaveTextContent('G/B');
    fireEvent.click(chord(1));
    expect(one()).toBeNull();
  });
  it('a chord the app doesn’t know says so', () => {
    draw({ lyrics: '# Verse\n[C7#9#5]Paper lamps' });
    fireEvent.click(chord(0));
    expect(screen.getByText('No shape for this chord yet')).toBeInTheDocument();
  });
  it('while the song plays, or a finger writes on it: it is a tap on the page', () => {
    draw({ off: true });
    fireEvent.click(chord(0));
    expect(one()).toBeNull();
    expect(page).toHaveBeenCalledTimes(1);
  });
  it('with the pencil in hand a tap on a chord writes: no shape', () => {
    const song = { lyrics: LYRICS, marks: {} };
    render(
      <PencilInHand.Provider value>
        <SongShapes content={song} view="chords" beside={false} off={false}>
          <SongBody page song={song} view="chords" size={20} />
        </SongShapes>
      </PencilInHand.Provider>,
    );
    fireEvent.click(chord(0));
    expect(one()).toBeNull();
  });
});

describe('a tap on a chord of the chart', () => {
  const CHART = { v: 1, source: 'ireal', title: 'x', key: 'C', time: '4/4', sections: [{ label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['A-7', 'x'] }] }] } as SongChart;
  const onChart = (n: number) => document.querySelectorAll<HTMLElement>('[data-bar] [data-chord]')[n];
  const shown = () => one()?.querySelector('[data-shape]')?.getAttribute('data-shape');
  it('the same answer as on the words: its shape, the band’s own when it has one', () => {
    draw({ chart: CHART, view: 'structure', marks: { shapes: { C: 'x35553' } } });
    expect(onChart(0)).toHaveClass('cursor-pointer');
    fireEvent.click(onChart(0));
    expect(shown()).toBe('x35553');
    expect(page).not.toHaveBeenCalled();
    fireEvent.click(onChart(1));
    expect(one()).toHaveTextContent('Am7');
    fireEvent.click(onChart(1));
    expect(one()).toBeNull();
  });
  it('a repeat sign has no shape, and in another key it is the new chord’s', () => {
    draw({ chart: CHART, view: 'structure', marks: { shapes: { C: 'x35553' } }, semitones: 2 });
    fireEvent.click(onChart(2));
    expect(one()).toBeNull();
    fireEvent.click(onChart(0));
    expect(shown()).toBe('xx0232');
  });
  it('while the song plays it is a tap on the page; the row of shapes stays with the words', () => {
    draw({ chart: CHART, view: 'structure', marks: { showShapes: true }, off: true });
    fireEvent.click(onChart(0));
    expect(one()).toBeNull();
    expect(page).toHaveBeenCalledTimes(1);
    expect(row()).toEqual([]);
  });
  it('no chart: the boxes of the chords answer too', () => {
    draw({ view: 'structure' });
    const box = [...document.querySelectorAll<HTMLElement>('[data-tap-chord]')].find((x) => x.textContent === 'Am')!;
    fireEvent.click(box);
    expect(one()).toHaveTextContent('Am');
    expect(page).not.toHaveBeenCalled();
  });
});
