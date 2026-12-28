/** The bar's Rhythm and Phrase panels (3.27, 3.28): what a tap writes into the chart. */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { ChartBar, SongChart } from '@/lib/ireal';
import { addPhraseBar, dropPhraseBar, readPhrase, soundOf, toXml, type Staff } from '@/lib/phrase';
import { changedFields, draftChanges, draftOf } from '@/lib/songDraft';
import type { Song } from '@/lib/services/songs';
import { phrasesInKey, phrasesSigned, prefersFlats, transposeChart, transposeChord, transposeKey } from '@/lib/transpose';
import { editBar } from '@/lib/songPage/build';
import { takeFrom } from '@/lib/songPage/barMusic';
import { PhrasePad, RhythmButton, RhythmPad } from '../editor/barMusic';
import { ChordChartView } from '@/app/components/ui/ChordChart';
import { keepPhrases } from '@/lib/songPage/prefs';
import { growZoom } from '@/app/components/score/PhraseStaff';

// The engraver draws in a real browser only.
vi.mock('@/app/components/score/PhraseStaff', async (real) => ({
  ...(await real<typeof import('@/app/components/score/PhraseStaff')>()),
  PhraseStaff: ({ label }: { label: string }) => <div role="img" aria-label={label} />,
  PhraseStrip: ({ phrase, first }: { phrase: { name: string }; first: number }) => <div role="img" aria-label={`${phrase.name}, notes for bar ${first + 1}`} />,
}));
vi.mock('@/lib/score/store', () => ({ useSongScore: () => null, scoreText: vi.fn() }));

afterEach(() => { cleanup(); localStorage.clear(); });

const bars = (n: number): ChartBar[] => Array.from({ length: n }, () => ({ chords: ['C'] }));
const chartOf = (list: ChartBar[] = bars(4), more: Partial<SongChart> = {}) => ({ source: 'manual', key: 'C', time: '4/4', sections: [{ label: 'A', bars: list }], ...more }) as SongChart;

/** The panel over a chart that keeps what is written, as the editor does. */
function mount(Pad: typeof RhythmPad, first: SongChart, at: [number, number] = [0, 0], props: { wide?: boolean; onPhrase?: () => void } = {}) {
  const now = { chart: first };
  const Host = () => {
    const [chart, setChart] = React.useState(first);
    now.chart = chart;
    return <Pad chart={chart} at={at} wide={!!props.wide} onPhrase={props.onPhrase} change={(f, bar) => setChart((c) => editBar(c, at[0], bar ?? at[1], f))} />;
  };
  render(<Host />);
  return { bar: (j = at[1]) => now.chart.sections[at[0]].bars[j] };
}
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const notesOf = (bar: ChartBar) => readPhrase(bar.phrase!.xml)!.notes.map((n) => ({ t: n.t, len: n.len, p: n.p }));

describe('Rhythm in the bar', () => {
  it('takes a ready one, then figures after it, until the bar is full', () => {
    const at = mount(RhythmPad, chartOf());
    tap('dotted quarter, eighth');
    expect(at.bar().rhythm).toBe('4. 8');
    tap('Half');
    expect(at.bar().rhythm).toBe('4. 8 2');
    tap('Quarter');
    expect(at.bar().rhythm).toBe('4. 8 2');
    expect(screen.getByText('The bar is full.')).toBeTruthy();
    tap('Clear');
    expect(at.bar()).not.toHaveProperty('rhythm');
  });
  it('writes a triplet whole and takes it out whole, and ties, rests and dots the last figure', () => {
    const at = mount(RhythmPad, chartOf());
    tap('Triplet');
    tap('Eighth');
    expect(at.bar().rhythm).toBe('8t 8t 8t');
    tap('Delete the figure');
    expect(at.bar()).not.toHaveProperty('rhythm');
    tap('Triplet');
    tap('Quarter');
    tap('Dotted');
    tap('Tie to the next');
    expect(at.bar().rhythm).toBe('4.~');
    tap('Rest');
    expect(at.bar().rhythm).toBe('4.r');
  });
  it('keeps a key that is off able to hold the focus', () => {
    mount(RhythmPad, chartOf());
    const key = screen.getByRole('button', { name: 'Rest' }) as HTMLButtonElement;
    expect(key.getAttribute('aria-disabled')).toBe('true');
    expect(key.disabled).toBe(false);
  });
  it('makes a phrase with the same figures when a phone bar can no longer show them', () => {
    const onPhrase = vi.fn();
    const at = mount(RhythmPad, chartOf([{ chords: ['C'], rhythm: '16 16 16 16 16 16 16 16 16 16 16 16 16 16 16 16' }]), [0, 0], { onPhrase });
    tap('Make it a phrase');
    expect(at.bar()).not.toHaveProperty('rhythm');
    expect(at.bar().phrase).toMatchObject({ name: 'Rhythm', bars: 1 });
    expect(notesOf(at.bar())).toHaveLength(16);
    expect(onPhrase).toHaveBeenCalled();
  });
  it('shows the word on the chords row until the bar has figures', () => {
    const { rerender } = render(<RhythmButton onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Rhythm' }).textContent).toBe('Rhythm');
    rerender(<RhythmButton rhythm="8 4" onClick={() => {}} />);
    expect(screen.getByRole('button', { name: 'Rhythm: eighth, quarter' })).toBeTruthy();
  });
});

describe('Phrase on the staff', () => {
  it('writes from the piano, two bars of guitar to start, one note after the other', () => {
    const at = mount(PhrasePad, chartOf());
    tap('C4');
    tap('E4');
    expect(at.bar().phrase).toMatchObject({ name: 'Guitar', bars: 2 });
    expect(notesOf(at.bar())).toEqual([{ t: 0, len: 12, p: 28 }, { t: 12, len: 12, p: 30 }]);
    expect(screen.getByText('Next: quarter, bar 1, beat 3')).toBeTruthy();
  });
  it('opens the phrase from any of its bars, and takes it off the bar that carries it', () => {
    const first = mount(PhrasePad, chartOf());
    tap('C4');
    const phrase = first.bar().phrase!;
    cleanup();
    const at = mount(PhrasePad, chartOf([{ chords: ['C'], phrase }, { chords: ['F'] }]), [0, 1]);
    tap('One bar less');
    expect(at.bar(0).phrase!.bars).toBe(1);
    expect(at.bar(1)).not.toHaveProperty('phrase');
    tap('Remove the phrase');
    expect(at.bar(0)).not.toHaveProperty('phrase');
  });
  it('writes with the letter keys on a large screen, in the chart’s key, with the piano under them', () => {
    const at = mount(PhrasePad, chartOf(bars(1), { key: 'G' }), [0, 0], { wide: true });
    expect(screen.getByRole('group', { name: 'Piano' })).toBeTruthy();
    const staff = screen.getByRole('group', { name: /^Staff, 1 bar/ });
    fireEvent.keyDown(staff, { key: 'f' });
    fireEvent.keyDown(staff, { key: '2' });
    fireEvent.keyDown(staff, { key: 'g' });
    expect(readPhrase(at.bar().phrase!.xml)!.staff.fifths).toBe(1);
    expect(notesOf(at.bar()).map((n) => n.len)).toEqual([12, 24]);
    // A quarter and a half are in: one beat is left, and a half doesn't fit it.
    expect(screen.getByText('That length doesn’t fit there. Pick a shorter one.')).toBeTruthy();
  });
  it('writes from the piano on a large screen too', () => {
    const at = mount(PhrasePad, chartOf(bars(1)), [0, 0], { wide: true });
    tap('E4');
    expect(notesOf(at.bar()).map((n) => n.p)).toEqual([30]);
    expect(at.bar().phrase!.key).toBe('C');
  });
  it('keeps the piano’s keys light and dark in both themes', () => {
    mount(PhrasePad, chartOf(bars(1)));
    const white = screen.getByRole('button', { name: 'C4' }).className, black = screen.getByRole('button', { name: 'C♯4' }).className;
    expect(white).toContain('bg-white');
    expect(black).toContain('bg-black');
    expect(white + black).not.toMatch(/bg-(background|foreground)/);
  });
  it('doesn’t write what the saved chart has no room for, and says so', () => {
    const at = mount(PhrasePad, chartOf([{ chords: ['C'], text: 'x'.repeat(240_000) }]));
    tap('C4');
    expect(at.bar()).not.toHaveProperty('phrase');
    expect(screen.getByText(/The chart has no room left/)).toBeTruthy();
  });
  it('leaves a phrase with more than it writes as it is, until "Edit only the notes"', () => {
    const staff: Staff = { bars: 1, beats: 4, type: 4, fifths: 0, clef: 'G' };
    const xml = toXml([{ t: 0, len: 12, p: 28 }], staff, 'Sax').replace('<voice>', '<lyric><text>la</text></lyric><voice>');
    mount(PhrasePad, chartOf([{ chords: ['C'], phrase: { xml, bars: 1, name: 'Sax' } }]));
    expect(screen.queryByRole('group', { name: 'Piano' })).toBeNull();
    tap('Edit only the notes');
    expect(screen.getByRole('group', { name: 'Piano' })).toBeTruthy();
  });
});

describe('a take from a file', () => {
  const want: Staff = { bars: 1, beats: 4, type: 4, fifths: 0, clef: 'G' };
  const file = (staff: Staff) => toXml([{ t: 0, len: 12, p: 28 }], staff, 'Trumpet');
  it('goes on after the bars taken, not over them', async () => {
    const at = mount(PhrasePad, chartOf(bars(1)));
    const xml = toXml([{ t: 0, len: 48, p: 28 }], want, 'Violin');
    fireEvent.change(screen.getByLabelText('Phrase file'), { target: { files: [{ name: 'a.musicxml', arrayBuffer: async () => new TextEncoder().encode(xml).buffer }] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Add: Put it in the chart' }));
    expect(at.bar().phrase!.key).toBe('C');
    expect(screen.getByText('The phrase is full. Tap a note to change it.')).toBeTruthy();
  });
  it('moves a transposing part to the chart’s key', () => {
    expect(takeFrom(file({ ...want, fifths: 2, tr: -2 }), 'P1', 0, 1, want)).toMatchObject({ name: 'Trumpet', up: 0, time: null, silent: false });
    expect(takeFrom(file({ ...want, fifths: 2 }), 'P1', 0, 1, want)!.up).toBe(-2);
    // The song's own score: as far as the band plays it, whatever the two keys say.
    expect(takeFrom(file({ ...want, fifths: 2 }), 'P1', 0, 1, want, 0)!.up).toBe(0);
    expect(takeFrom(file({ ...want, fifths: 2 }), 'P1', 0, 1, want, 3)!.up).toBe(3);
  });
  it('says when the bars are in another time', () => {
    expect(takeFrom(file({ ...want, beats: 3 }), 'P1', 0, 1, want)!.time).toBe('3/4');
  });
});

/** `transposeChart` as 1.1.0 ships it (354cd63c0, src/lib/transpose.ts): it knows nothing of phrases. */
const transpose110 = (chart: SongChart, semitones: number): SongChart => {
  if (!semitones) return chart;
  const flats = prefersFlats(chart.key, semitones);
  return {
    ...chart,
    ...(chart.key ? { key: transposeKey(chart.key, semitones) } : {}),
    sections: chart.sections.map((s) => ({ ...s, bars: s.bars.map((b) => ({ ...b, chords: b.chords.map((c) => transposeChord(c, semitones, flats)) })) })),
  };
};

describe('a chart 1.1.0 has transposed', () => {
  const written = (key = 'C') => chartOf([{ chords: ['C'], phrase: { xml: toXml([{ t: 0, len: 12, p: 28 }], { bars: 1, beats: 4, type: 4, fifths: 0, clef: 'G' }, 'Keys'), bars: 1, name: 'Keys', key: 'C' } }], { key });
  const heard = (c: SongChart) => soundOf(c.sections[0].bars[0].phrase!)[0].m;
  it('draws and plays the phrase in the chart’s key, the shortest way', () => {
    // C4 is 60.
    for (const [by, m] of [[2, 62], [-3, 57], [5, 65], [7, 55], [12, 60]]) {
      const moved = transpose110(written(), by);
      expect(moved.sections[0].bars[0].phrase!.up).toBeUndefined();
      expect([by, heard(phrasesInKey(moved))]).toEqual([by, m]);
      expect(heard(transposeChart(moved, 0))).toBe(m);
    }
  });
  it('goes on from there when it is transposed again here', () => {
    const c = transposeChart(transpose110(written(), 2), 2);
    expect(c.key).toBe('E');
    expect(heard(c)).toBe(64);
    expect(phrasesInKey(c)).toBe(c);
  });
  describe('and that has no key', () => {
    const P = () => ({ xml: toXml([{ t: 0, len: 12, p: 28 }], { bars: 1, beats: 4, type: 4, fifths: 0, clef: 'G' }, 'Keys'), bars: 1, name: 'Keys' });
    const keyless = (chords: string[][]) => chartOf(chords.map((c, i) => ({ chords: c, ...(i ? {} : { phrase: P() }) })), { key: undefined });
    // Saved here: that is when a phrase is told where it stands.
    const saved = (c: SongChart) => {
      const song = { id: 's1', title: 'Ferry Lights', chord_chart: null } as unknown as Song;
      return draftChanges(song, { ...draftOf(song), chart: c }).chord_chart!;
    };
    it('its chords, all moved together, say how far', () => {
      for (const [by, m] of [[2, 62], [-3, 57], [5, 65], [7, 55]]) {
        const moved = transpose110(saved(keyless([['C', 'A-7/G'], ['F^7'], ['Bb7']])), by);
        expect([by, heard(phrasesInKey(moved)), heard(transposeChart(moved, 0))]).toEqual([by, m, m]);
        // Once: what is drawn is in place, and so is what is saved next.
        const there = phrasesInKey(moved);
        expect(phrasesInKey(there)).toBe(there);
        expect(heard(phrasesInKey(saved(moved)))).toBe(m);
      }
    });
    it('goes on from there when it is transposed here, saved or not', () => {
      const c = transposeChart(keyless([['C'], ['F']]), 2);
      expect([heard(c), heard(phrasesInKey(c)), heard(phrasesInKey(transpose110(c, 3)))]).toEqual([62, 62, 65]);
    });
    it('stays where it is when a chord changed too, or when only one chord is there to ask', () => {
      const changed = transpose110(saved(keyless([['C'], ['F'], ['G']])), 2);
      changed.sections[0].bars[1].chords = ['E-7'];
      expect(phrasesInKey(changed)).toBe(changed);
      const one = transpose110(saved(keyless([['C'], ['C']])), 2);
      expect(phrasesInKey(one)).toBe(one);
      // From before phrases said it.
      const old = transpose110(keyless([['C'], ['F']]), 2);
      expect(phrasesInKey(old)).toBe(old);
    });
    it('a song nobody touched has nothing to save, and a phrase with no key gets the chart’s when it does', () => {
      const song = { id: 's1', title: 'Ferry Lights', chord_chart: { ...keyless([['C'], ['F']]), title: 'Ferry Lights' } } as unknown as Song;
      expect(draftChanges(song, draftOf(song))).toEqual({});
      expect(changedFields(song, { ...draftOf(song), chart: phrasesSigned(draftOf(song).chart!) })).toEqual([]);
      const inC = { ...keyless([['C'], ['F']]), key: 'C' };
      expect(saved(inC).sections[0].bars[0].phrase!.key).toBe('C');
      expect(heard(phrasesInKey(transpose110(saved(inC), 2)))).toBe(62);
    });
  });
  it('leaves a chart alone when its phrases are in its key, or it has none', () => {
    for (const c of [written(), chartOf(), chartOf(bars(1), { key: undefined })]) expect(phrasesInKey(c)).toBe(c);
  });
  it('shows it in the new key in the panel, and keeps it there when a note is added', () => {
    const at = mount(PhrasePad, transpose110(written(), 2));
    tap('E4');
    expect(at.bar().phrase!.key).toBe('D');
    expect(readPhrase(at.bar().phrase!.xml)!.staff.fifths).toBe(2);
    expect(notesOf(at.bar()).map((n) => n.p)).toEqual([29, 30]);
  });
});

describe('reading what is written on the bars', () => {
  const read = () => chartOf([{ chords: ['C'], rhythm: '8 4' }, { chords: ['F'], phrase: { xml: toXml([{ t: 0, len: 12, p: 28 }], { bars: 1, beats: 4, type: 4, fifths: 0, clef: 'G' }, 'Guitar'), bars: 1, name: 'Guitar' } }]);
  it('shows it on the song page and in Live, with the player named', () => {
    for (const page of [true, false]) {
      render(<ChordChartView page={page} chart={read()} size={24} />);
      expect(screen.getByRole('img', { name: 'Rhythm: eighth, quarter' })).toBeTruthy();
      expect(screen.getByRole('img', { name: 'Guitar, notes for bar 2' })).toBeTruthy();
      cleanup();
    }
  });
  it('hides it with "Phrases and rhythm", but never in the editor', () => {
    keepPhrases(false);
    for (const page of [true, false]) {
      render(<ChordChartView page={page} chart={read()} size={24} />);
      expect(screen.queryByRole('img', { name: /Rhythm|notes for/ })).toBeNull();
      cleanup();
    }
    render(<ChordChartView page chart={read()} size={24} pick={{ bar: () => ({}), section: () => ({}) }} />);
    expect(screen.getByRole('img', { name: 'Rhythm: eighth, quarter' })).toBeTruthy();
  });
});

describe('the editor’s staff on a narrow phone (7.6)', () => {
  it('gets smaller to fit two bars, down to 0.8, then scrolls', () => {
    expect(growZoom(1, 328, 390)).toBeCloseTo(0.84, 2);
    expect(growZoom(1, 328, 600)).toBe(0.8);
    expect(growZoom(1, 700, 390)).toBe(1);
    expect(growZoom(1.25, 0, 390)).toBe(1.25);
  });
});

describe('a stored phrase with nothing to read in it', () => {
  const broken = { xml: '<nothing/>', bars: 2, name: 'Sax' };
  it('still gains and loses bars under it', () => {
    expect(dropPhraseBar(broken, 0)).toEqual({ ...broken, bars: 1 });
    expect(addPhraseBar(broken, 0)).toEqual({ ...broken, bars: 3 });
  });
  it('opens in the editor as it is', () => {
    mount(PhrasePad, chartOf([{ chords: ['C'], phrase: broken }, { chords: ['F'] }]));
    expect(screen.getByRole('button', { name: 'Remove the phrase' })).toBeTruthy();
  });
});
