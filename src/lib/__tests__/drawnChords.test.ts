// A rehearsal note is typed by hand: its chords are drawn as the app draws them, its words stay as typed.
import { expect, it } from 'vitest';
import { drawnChords } from '../drawnChords';

it.each([
  ['Bridge goes to Eb, not Ebm7', 'Bridge goes to E♭, not E♭m7'],
  ['Hold F#m7b5 then Bb/D.', 'Hold F♯m7♭5 then B♭/D.'],
  ['Last chorus in Ab', 'Last chorus in A♭'],
  // German for "from": a sentence starts with it.
  ['Ab Takt 12 leiser. Ab hier Bb', 'Ab Takt 12 leiser. Ab hier B♭'],
  ['Take #2, a Bass solo', 'Take #2, a Bass solo'],
])('%s', (typed, drawn) => expect(drawnChords(typed)).toBe(drawn));
