/**
 * ♭ and ♯ at the letters' size and weight, on every platform.
 *
 * Geist and Geist Mono have no U+266D / U+266F, so each system falls back to
 * a font of its own (tiny on iOS, different again on Android). Here each
 * accidental is drawn as a small inline SVG in the text's colour, sized in
 * em; the character itself stays in the DOM (visually hidden), so copy,
 * screen readers and textContent still read "E♭m".
 */
import React from 'react';
import '@/styles/accidentals.css';

const SPLIT = /([♭♯])/;

const Flat = () => (
  <svg viewBox="0 0 10 18" aria-hidden focusable="false" data-acc-glyph="flat">
    <path d="M2.5 1v15.5c2.6-1.4 5.5-3.2 5.5-5.9 0-2.4-2.6-3.1-5.5-1.1" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Sharp = () => (
  <svg viewBox="0 0 12 18" aria-hidden focusable="false" data-acc-glyph="sharp">
    <path d="M4 2v15M8 1v15M1.5 7.5l9-2M1.5 12.5l9-2" fill="none" stroke="currentColor" strokeLinecap="round" />
  </svg>
);

/** One accidental: the hidden character for text, the drawn one for the eye. */
export const Accidental: React.FC<{ kind: '♭' | '♯' }> = ({ kind }) => (
  <span data-acc className="bw-acc">
    <span className="bw-acc-char">{kind}</span>
    {kind === '♭' ? <Flat /> : <Sharp />}
  </span>
);

/** Text with its ♭ / ♯ drawn ("E♭m", "F♯7/C♯"); plain text passes through. */
export const AccText: React.FC<{ text: string | null | undefined }> = ({ text }) => {
  if (!text) return null;
  if (!SPLIT.test(text)) return <>{text}</>;
  return (
    <>
      {text.split(SPLIT).map((part, i) => (part === '♭' || part === '♯' ? <Accidental key={i} kind={part} /> : part ? <React.Fragment key={i}>{part}</React.Fragment> : null))}
    </>
  );
};
