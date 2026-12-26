// A rehearsal note is typed by hand: its chords are drawn as the app draws them, its words stay as typed.
import { expect, it } from 'vitest';
import { noteParts } from '../drawnChords';

const drawnChords = (text: string) => noteParts(text).map((p) => p.text).join('');

it.each([
  ['Bridge goes to Eb, not Ebm7', 'Bridge goes to E♭, not E♭m7'],
  ['Hold F#m7b5 then Bb/D.', 'Hold F♯m7♭5 then B♭/D.'],
  ['Last chorus in Ab', 'Last chorus in A♭'],
  // German for "from": a sentence starts with it.
  ['Ab Takt 12 leiser. Ab hier Bb', 'Ab Takt 12 leiser. Ab hier B♭'],
  ['Take #2, a Bass solo', 'Take #2, a Bass solo'],
])('%s', (typed, drawn) => expect(drawnChords(typed)).toBe(drawn));

it('knows which words are chords, so capitals leave them alone', () => {
  const chords = (text: string) => noteParts(text).filter((p) => p.chord).map((p) => p.text);
  expect(chords('Vamp Em7, then F#m7b5/C#. A Bass solo on D')).toEqual(['Em7', 'F♯m7♭5/C♯']);
  expect(chords('Add the Drums and Backing, Emma leads')).toEqual([]);
});
