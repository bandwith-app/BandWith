import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { AccText } from '../Accidentals';
import { ChordToken } from '../MusicSymbol';

afterEach(cleanup);

describe('♭ / ♯ drawn at the letters\' size (Geist has no glyph for them)', () => {
  it('draws each accidental and keeps the text as it is', () => {
    const { container } = render(
      <p>
        <AccText text="E♭m · F♯7/C♯" />
      </p>,
    );
    expect(container.textContent).toBe('E♭m · F♯7/C♯');
    expect(container.querySelectorAll('[data-acc-glyph="flat"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-acc-glyph="sharp"]')).toHaveLength(2);
    // The drawn one is for the eye only.
    container.querySelectorAll('svg').forEach((svg) => expect(svg).toHaveAttribute('aria-hidden'));
  });

  it('a chord is one word, its small m kept in a label in capitals', () => {
    const { container } = render(<AccText text="Hold F♯m7♭5 here" />);
    const word = container.querySelector('.whitespace-nowrap');
    expect(word).toHaveTextContent('F♯m7♭5');
    expect(word).toHaveClass('normal-case');
  });

  it('plain text passes through untouched', () => {
    const { container } = render(
      <p>
        <AccText text="Dm · 120 BPM" />
      </p>,
    );
    expect(container.innerHTML).toBe('<p>Dm · 120 BPM</p>');
  });

  it('chord tokens in the song use it too ("Bb7" → B♭7)', () => {
    const { container } = render(<ChordToken token="Bb7" />);
    expect(container.textContent).toBe('B♭7');
    expect(container.querySelector('[data-acc-glyph="flat"]')).not.toBeNull();
  });
});
