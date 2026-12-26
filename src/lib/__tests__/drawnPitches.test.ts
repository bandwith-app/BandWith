// Point of 12-26: a key is never "Eb" to the eye, also inside a part's name from a notation file.
import { expect, it } from 'vitest';
import { drawnPitches } from '../accidentalShapes';

it.each([
  ['Trumpet in Bb', 'Trumpet in B♭'],
  ['Eb Alto Sax', 'E♭ Alto Sax'],
  ['F#-Whistle', 'F♯-Whistle'],
  ['Clarinet (Bb) 1', 'Clarinet (B♭) 1'],
  ['Clarinet in Bb1', 'Clarinet in Bb1'],
  ['Abby', 'Abby'],
  ['Drums', 'Drums'],
])('%s', (from, to) => expect(drawnPitches(from)).toBe(to));
