/**
 * What an instrument can be asked to play, as WRITTEN for it (a B♭ trumpet's
 * part is read as it stands). Generous on purpose: a note outside is far more
 * likely misread than written.
 */
import { midi, staffPlace, type Pitch } from './notes';

/** [words in the part's name, lowest, highest] in MIDI numbers (C4 = 60). First match wins. */
const RANGES: [RegExp, number, number][] = [
  [/piccolo|ottavino/i, 60, 100],
  [/bass clarinet|clarinetto basso/i, 48, 91],
  [/clar/i, 50, 97],
  [/alto flute/i, 58, 98],
  [/flute|flauto|fl[oö]te|flauta/i, 58, 99],
  [/english horn|corno inglese|cor anglais/i, 57, 91],
  [/oboe/i, 57, 93],
  [/contrabassoon|controfagotto/i, 32, 67],
  [/bassoon|fagott/i, 33, 77],
  [/sax/i, 57, 96],
  [/flugel|cornet|trumpet|tromba\b|trombe\b|trompet/i, 52, 89],
  [/horn|corno|corni\b|cor\b|trompa/i, 40, 86],
  [/bass trombone/i, 28, 72],
  // Down to C2 with the valve, and a pedal note under it.
  [/tromb|posaune/i, 34, 79],
  [/tuba|sousaphone/i, 24, 67],
  [/euphonium|baritone horn/i, 36, 79],
  [/double bass|upright bass|contrab|kontrab/i, 36, 79],
  [/bass guitar|electric bass|e-?bass|basso elettrico/i, 35, 79],
  [/viol(?:a|e)\b|bratsche/i, 48, 93],
  [/violon?cell|cello/i, 36, 88],
  [/violin|violon\b|geige|fiddle/i, 55, 103],
  [/guitar|chitarra|gitarre/i, 50, 91],
  [/ukulele/i, 60, 93],
  [/piano|keys|keyboard|organ|tastier|synth|harp|arpa/i, 21, 108],
  [/soprano|voice|vocal|voce|canto|alto|tenor|baritone|choir|coro/i, 40, 88],
];

const STAFF_BOTTOM: Record<string, number> = {
  // The place (steps from C0) of the lowest line.
  treble: 4 * 7 + 2, // E4
  bass: 2 * 7 + 4, // G2
  alto: 3 * 7 + 3, // F3
  tenor: 3 * 7 + 1, // D3
  treble8vb: 3 * 7 + 2, // E3
};

/** Lines and spaces a part on this clef can go beyond the staff: five ledger lines. */
const LEDGER_PLACES = 11;

/** Outside what this part can play, or further from the staff than anyone writes. */
export function outOfRange(p: Pitch, partName: string, clef: string): boolean {
  const range = RANGES.find(([re]) => re.test(partName));
  // Guitar parts come on a plain treble clef and on one with a small 8: both are fine.
  if (range && clef !== 'treble8vb' && (midi(p) < range[1] || midi(p) > range[2])) return true;
  const bottom = STAFF_BOTTOM[clef];
  if (bottom === undefined) return false;
  const place = staffPlace(p);
  return place < bottom - LEDGER_PLACES || place > bottom + 8 + LEDGER_PLACES;
}
