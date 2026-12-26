import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { TransposeControl } from '@/app/components/ui/Transpose';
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
