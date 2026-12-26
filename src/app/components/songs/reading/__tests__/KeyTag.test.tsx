import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { TransposeControl } from '@/app/components/ui/Transpose';
import { SongPlace } from '@/app/components/strong/SongRows';
import { farFrom, playedKeyOf } from '@/lib/songPage/setKeys';
import { KeyTag } from '../SetKey';

afterEach(cleanup);

/** What the eye reads (the words for a screen reader are apart). */
const seen = (el: Element) => (el.querySelector('[aria-hidden]:not(svg)') ?? el).textContent;

describe('the key a song is played in', () => {
  it('another than its own: that key, then by how much, smaller; up with a plus, down with a real minus', () => {
    const { container, rerender } = render(<KeyTag own="C" inSet="D" />);
    expect(seen(container)).toBe('D +2');
    expect(container.textContent).toContain('D, 2 semitones up from C');
    expect(container.querySelector('[data-by]')!.textContent!.trim()).toBe('+2');
    rerender(<KeyTag own="B" inSet="Bb" />);
    expect(seen(container)).toBe('B♭ \u22121');
    expect(container.textContent).toContain('B♭, 1 semitone down from B');
  });

  it('one that is not moved is only its key: never "+0"', () => {
    const { container, rerender } = render(<KeyTag own="Ebm" />);
    expect(container.textContent).toBe('E♭m');
    rerender(<KeyTag own="Ebm" inSet="D#m" />);
    expect(container.textContent).toBe('E♭m');
    expect(container.querySelector('[data-moved]')).toBeNull();
  });

  it('the key and its difference are one: they never part', () => {
    const { container } = render(<KeyTag own="C" inSet="D" framed />);
    expect(container.querySelector('[data-moved="2"]')!.className).toMatch(/whitespace-nowrap/);
    expect(container.querySelector('[data-moved="2"]')!.className).toMatch(/shrink-0/);
  });
});

describe('the song’s label corrected from major to minor, with the same chords', () => {
  const tag = (inSet: string, own: string) => render(<KeyTag own={own} inSet={playedKeyOf(inSet, own)} />).container;
  it('C, played in D, is Am now: "Bm +2", a minor key beside a minor one, as far as before', () => {
    const c = tag('D', 'Am');
    expect(seen(c)).toBe('Bm +2');
    expect(c.textContent).toContain('Bm, 2 semitones up from Am');
  });

  it('with flats: E♭ in the setlist, Am the song: "Cm +3"; and at its own notes, only its key', () => {
    expect(seen(tag('Eb', 'Am'))).toBe('Cm +3');
    expect(tag('Eb', 'Cm').textContent).toBe('Cm');
  });

  it('my version in Am of the band’s in C: Am, as I wrote it, with no number', () => {
    expect(render(<KeyTag {...farFrom('Am', 'C')} />).container.textContent).toBe('Am');
    expect(render(<SongPlace name="My songs" songKey="Am" own="C" />).container.textContent).toContain('Am');
  });
});

describe('my key, on top of the setlist’s', () => {
  it('the number between the arrows is counted from the song’s own key, like the one beside the name', () => {
    const { container, rerender } = render(<TransposeControl semitones={0} songKey="A" own="G" onChange={() => {}} />);
    expect(container.textContent).toBe('A+2');
    rerender(<TransposeControl semitones={1} songKey="A" own="G" onChange={() => {}} />);
    expect(container.textContent).toBe('B♭+3');
    expect(container.querySelector('[aria-label="Back to A"]')).toBeTruthy();
    // In no setlist, or in one that plays it as it is: as before.
    rerender(<TransposeControl semitones={-1} songKey="A" own="A" onChange={() => {}} />);
    expect(container.textContent).toBe('A♭\u22121');
    expect(container.querySelector('[aria-label="Back to the original key"]')).toBeTruthy();
  });
});
