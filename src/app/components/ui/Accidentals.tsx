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
import { ACC_H, ACC_SPLIT, ACCIDENTALS, drawnPitches, type AccidentalChar } from '@/lib/accidentalShapes';
import { noteParts } from '@/lib/drawnChords';
import '@/styles/accidentals.css';

/** One accidental: the hidden character for text, the drawn one for the eye. */
export const Accidental: React.FC<{ kind: AccidentalChar }> = ({ kind }) => (
  <span data-acc className="bw-acc">
    <span className="bw-acc-char">{kind}</span>
    <svg viewBox={`0 0 ${ACCIDENTALS[kind].w} ${ACC_H}`} aria-hidden focusable="false" data-acc-glyph={ACCIDENTALS[kind].name}>
      <path d={ACCIDENTALS[kind].d} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </span>
);

/** A part's name as the file wrote it, its pitch drawn: "Trumpet in B♭". */
export const PartName: React.FC<{ name: string }> = ({ name }) => <AccText text={drawnPitches(name)} />;

/** What someone typed (a note, a to-do, a section's name), its chords drawn: "Bridge goes to E♭". In a label in capitals the chord stays as it is: "VAMP Em7". */
export const NoteText: React.FC<{ text: string | null | undefined }> = ({ text }) => (
  <>{text && noteParts(text).map((p, i) => (p.chord ? <span key={i} className="normal-case whitespace-nowrap">{drawn(p.text)}</span> : <AccText key={i} text={p.text} />))}</>
);

const drawn = (word: string) => word.split(ACC_SPLIT).map((part, i) => (part === '♭' || part === '♯' ? <Accidental key={i} kind={part} /> : part ? <React.Fragment key={i}>{part}</React.Fragment> : null));

/** Text with its ♭ / ♯ drawn ("E♭m", "F♯7/C♯"); plain text passes through. */
export const AccText: React.FC<{ text: string | null | undefined }> = ({ text }) => {
  if (!text) return null;
  if (!ACC_SPLIT.test(text)) return <>{text}</>;
  // A chord is one word: "F♯m7♭5" never breaks in two, nor turns into F♯M7 in a label in capitals.
  return (
    <>
      {text.split(/(\s+)/).map((word, w) => (ACC_SPLIT.test(word) ? <span key={w} className="normal-case whitespace-nowrap">{drawn(word)}</span> : word))}
    </>
  );
};
