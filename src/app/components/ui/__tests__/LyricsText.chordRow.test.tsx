import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { LyricsText } from '../LyricsViewer';
import { SongBody } from '../SongViews';
import { TransposeProvider } from '../Transpose';

// Made-up song (no real lyrics); the intro is stored as songImport.ts writes it.
const LYRICS = [
  '# Intro',
  '♪ [A] [E/A]  [D]  [E/A] [A]  [D]',
  '♪ [A] | [D] | [F#m]  x2',
  '',
  '# Verse 1',
  '[C]Paper boats on the [G]river',
].join('\n');

afterEach(cleanup);

const line = (c: HTMLElement, at: string) => c.querySelector(`[data-line="${at}"]`) as HTMLElement;

describe('a line of chords only (reader, song page, Practice, Live)', () => {
  it('is one compact row of chords: no "♪", no empty word row under the chords', () => {
    const { container } = render(<LyricsText lyrics={LYRICS} size={20} />);
    const row = line(container, '0:0');
    expect(row).toHaveAttribute('data-chord-row');
    expect(row.textContent).not.toContain('♪');
    expect(row.querySelectorAll('.bw-chord-word')).toHaveLength(0);
    // Live v2 lights "line:chord": the same indexes as chordSync.lineChords.
    expect([...row.querySelectorAll('[data-chord]')].map((el) => [el.getAttribute('data-chord'), el.textContent])).toEqual([
      ['0', 'A'],
      ['1', 'E/A'],
      ['2', 'D'],
      ['3', 'E/A'],
      ['4', 'A'],
      ['5', 'D'],
    ]);
    // The highlight paints .bw-chord inside each chord (follow.css).
    expect(row.querySelectorAll('[data-chord] .bw-chord')).toHaveLength(6);
    // Two spaces between bars: a wider gap, not a bar line.
    expect(row.querySelectorAll('[data-chord-gap]')).toHaveLength(3);
    expect(container.textContent).not.toContain('♪');
  });

  it('draws "|" as a thin bar line, never as text, and keeps the repeat note', () => {
    const { container } = render(<LyricsText lyrics={LYRICS} size={20} />);
    const row = line(container, '0:1');
    expect(row.querySelectorAll('[data-bar]')).toHaveLength(2);
    expect(row.textContent).not.toContain('|');
    expect(row.querySelector('[data-chord-note]')).toHaveTextContent('x2');
  });

  it('transposes the row like any chord', () => {
    const { container } = render(
      <TransposeProvider semitones={2} songKey="A">
        <LyricsText lyrics={LYRICS} size={20} />
      </TransposeProvider>,
    );
    expect(line(container, '0:0').querySelector('[data-chord="0"]')).toHaveTextContent('B');
  });

  it('leaves a sung line as it was (chords above their words)', () => {
    const { container } = render(<LyricsText lyrics={LYRICS} size={20} />);
    const sung = line(container, '1:0');
    expect(sung).not.toHaveAttribute('data-chord-row');
    expect(sung.querySelectorAll('.bw-chord-word').length).toBeGreaterThan(0);
  });

  it('disappears in the Lyrics view (no lone "♪")', () => {
    const { container } = render(<SongBody song={{ lyrics: LYRICS }} view="lyrics" size={20} />);
    expect(container.textContent).not.toContain('♪');
    expect(container.textContent).not.toContain('|');
    expect(container.querySelector('[data-line="0:0"]')).toBeNull();
    expect(container).toHaveTextContent('Paper boats on the river');
  });
});
