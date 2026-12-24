import { describe, expect, it } from 'vitest';
import { alignBars, checkBar, checkPages, differences } from '../checks';
import { chordKey, parseChord } from '../chordSymbol';
import { parseReading } from '../format';
import { barTicks, noteText, parseNote, parseVoice, voiceTicks } from '../notes';
import { joinPages } from '../score';
import { bar, page, part, plain } from './helpers';

const reasons = (bars: Parameters<typeof plain>[0], i = 0, more = {}) => checkBar(joinPages([plain(bars, more)]).parts[0], i);
const Q4 = 'C5:q D5:q E5:q F5:q';

describe('note texts', () => {
  it.each(['Bb4:q.', 'F#5!:e', 'C4+E4+G4:h', 'G4:e/3', 'D5:h~', 'r:q', 'R', 'g:C5', 'Cbb5!:x..'])('%s goes to data and back', (t) => {
    expect(noteText(parseNote(t)!)).toBe(t);
  });
  it('refuses what is not a note', () => {
    for (const t of ['H4:q', 'C4', 'C4:z', 'r', 'C4:q...', '']) expect(parseNote(t)).toBeNull();
  });
  it('adds groups up exactly', () => {
    expect(voiceTicks(parseVoice(['C5:e/3', 'D5:e/3', 'E5:e/3', 'C5:s/5', 'C5:s/5', 'C5:s/5', 'C5:s/5', 'C5:s/5', 'r:h']), 0)).toBe(barTicks('4/4'));
  });
});

describe('a bar that music cannot be', () => {
  it('accepts a plain bar', () => expect(reasons([bar(Q4)])).toEqual([]));
  it('sees a bar too short or too long', () => {
    const three = bar('C5:q D5:q E5:q');
    expect(reasons([bar(Q4), three, bar(Q4)], 1)).toContain('length');
    expect(reasons([bar(Q4), bar(`${Q4} G5:e`), bar(Q4)], 1)).toContain('length');
  });
  it('allows a pick-up and the end that completes it', () => {
    const bars = [bar('G4:q'), bar(Q4), bar('C5:h.')];
    expect(reasons(bars, 0)).toEqual([]);
    expect(reasons(bars, 2)).toEqual([]);
  });
  it('allows a bar cut in two by a repeat', () => {
    const bars = [bar(Q4), bar('C5:h.', { marks: ['repeat-end'] }), bar('G4:q'), bar(Q4)];
    expect(reasons(bars, 1)).toEqual([]);
    expect(reasons(bars, 2)).toEqual([]);
  });
  it('sees a second voice of another length', () => {
    expect(reasons([bar(Q4, { voice2: ['C4:h'] })])).toContain('length');
  });
  it('sees notes the instrument does not have', () => {
    expect(reasons([bar('C7:w')])).toContain('range');
    expect(reasons([bar('E3:w')], 0, { name: 'Flute' })).toContain('range');
    expect(reasons([bar('C2:w')], 0, { name: '' })).toContain('range');
  });
  it('sees a sharp that nothing explains, and one that is missing', () => {
    expect(reasons([bar('F#5:w')])).toContain('accidental');
    expect(reasons([bar('F5:w')], 0, { key: 1 })).toContain('accidental');
    expect(reasons([bar('F#5!:h F5:h')])).toContain('accidental');
    expect(reasons([bar('F#5!:h F#5:h')])).toEqual([]);
    expect(reasons([bar('F#5!:h F5!:h')])).toEqual([]);
    // The sign holds for its own octave only.
    expect(reasons([bar('F#5!:h F4:h')])).toEqual([]);
  });
  it('lets a tied note keep its sign over the bar line', () => {
    expect(reasons([bar('F#5!:w~'), bar('F#5:h G5:h')], 1)).toEqual([]);
    expect(reasons([bar('F#5!:w'), bar('F#5:h G5:h')], 1)).toContain('accidental');
  });
  it('sees a tie to another pitch', () => {
    expect(reasons([bar('C5:h~ D5:h')])).toContain('tie');
    expect(reasons([bar('C5:h C5:h~'), bar('C5:w')])).toEqual([]);
  });
  it('sees half a triplet', () => {
    expect(reasons([bar('C5:e/3 D5:e/3 r:q r:h')])).toContain('group');
    expect(reasons([bar('C5:q/3 D5:e/3 r:q r:h')])).toEqual([]);
  });
  it('passes on what the reader was not sure of', () => {
    expect(reasons([bar(Q4, { sure: false })])).toEqual(['unsure']);
  });
});

describe('two readings', () => {
  const doubts = (a: ReturnType<typeof bar>[], b: ReturnType<typeof bar>[]) => checkPages([plain(a)], [plain(b)]);

  it('has nothing to say when they agree', () => {
    expect(doubts([bar(Q4), bar('R')], [bar(Q4), bar('r:w')]).doubts).toEqual([]);
  });
  it('flags one different note and keeps the other reading', () => {
    const { doubts: d } = doubts([bar(Q4), bar(Q4)], [bar(Q4), bar('C5:q D5:q E5:q G5:q')]);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ part: 0, bar: 1, reasons: ['notes'] });
    expect(d[0].other?.notes[3]).toBe('G5:q');
  });
  it('takes the second reading when the first one cannot be, and still asks', () => {
    const { score, doubts: d } = doubts([bar(Q4), bar('C5:q D5:q E5:q')], [bar(Q4), bar(Q4)]);
    expect(score.parts[0].bars[1].notes).toHaveLength(4);
    expect(d).toHaveLength(1);
    expect(d[0].other?.notes).toHaveLength(3);
  });
  it('knows the same chord written two ways', () => {
    const one = joinPages([plain([bar(Q4, { chords: ['Cmin7@1'] })])]).parts[0].bars[0];
    const two = joinPages([plain([bar(Q4, { chords: ['C-7@1'] })])]).parts[0].bars[0];
    expect(differences(one, two)).toEqual([]);
    expect(chordKey('Cm7')).not.toBe(chordKey('C7'));
    expect(chordKey('F/A')).not.toBe(chordKey('F'));
  });
  it('lines the bars up again after one that only one reading has', () => {
    const a = [bar(Q4), bar('G5:w'), bar('A4:h B4:h'), bar('C5:w')];
    const b = [bar(Q4), bar('A4:h B4:h'), bar('C5:w')];
    const s = (x: typeof a) => joinPages([plain(x)]).parts[0].bars;
    expect(alignBars(s(a), s(b))).toEqual([[0, 0], [1, -1], [2, 1], [3, 2]]);
    expect(doubts(a, b).doubts.map((d) => d.bar)).toEqual([1]);
    expect(doubts(b, a).doubts.map((d) => [d.bar, d.reasons[0]])).toEqual([[0, 'missing']]);
  });
  it('without a second reading every bar needs a look', () => {
    expect(checkPages([plain([bar(Q4), bar(Q4)])], [null]).doubts).toHaveLength(2);
  });
});

describe('pages', () => {
  it('carries the meter, and the key of the new page', () => {
    const s = joinPages([plain([bar('C5:h.')], { time: '3/4' }), plain([bar('C5:h.')], { time: null, key: -1 })]);
    expect(s.parts[0].bars.map((b) => [b.time, b.key])).toEqual([['3/4', 0], ['3/4', -1]]);
  });
  it('keeps a staff that is missing on one page silent there', () => {
    const s = joinPages([
      page([part([bar(Q4)], { name: 'Trumpet' }), part([bar('C3:w')], { name: 'Trombone', clef: 'bass' })]),
      page([part([bar('D3:w')], { name: 'Trombone', clef: 'bass', time: null })]),
    ]);
    expect(s.parts.map((p) => p.bars.map((b) => b.notes[0]))).toEqual([['C5:q', 'R'], ['C3:w', 'D3:w']]);
  });
  it('a meter or key said again where nothing changes is no sign', () => {
    const s = joinPages([plain([bar(Q4, { marks: ['time:4/4', 'key:0', 'rehearsal:A'] }), bar('C5:h.', { marks: ['time:3/4'] })])]);
    expect(s.parts[0].bars.map((b) => b.marks)).toEqual([['rehearsal:A'], ['time:3/4']]);
  });
  it('knows where a bar is in the photo', () => {
    const systems = [{ top: 100, bottom: 200, left: 50, barlines: [300, 500] }];
    const s = joinPages([page([part([bar(Q4), bar(Q4)])], { systems })], [{ width: 500, height: 1000 }]);
    expect(s.places[1]).toEqual({ page: 0, top: 0.1, bottom: 0.2, left: 0.6, right: 1, exact: true });
  });
  it('drops texts it does not know and says the bar is not sure', () => {
    const r = parseReading({ isMusic: true, handwritten: false, title: null, systems: [], parts: [{ name: 'x', clef: 'treble', key: 0, time: '4/4', tempo: null, bars: [{ notes: ['C5:w', '<b>'], voice2: [], chords: [], lyrics: [], marks: [], sure: true }] }] })!;
    expect(r.parts[0].bars[0]).toMatchObject({ notes: ['C5:w'], sure: false });
  });
  it('refuses an answer of another shape', () => {
    for (const v of [null, [], 'x', {}, { isMusic: true }, { isMusic: true, parts: [1] }]) expect(parseReading(v)).toBeNull();
  });
});

it('reads chord symbols', () => {
  expect(parseChord('F#m7b5/C')).toMatchObject({ root: { step: 'F', alter: 1 }, kind: 'half-diminished', bass: { step: 'C', alter: 0 } });
  expect(parseChord('Bb7#9')).toMatchObject({ kind: 'dominant', degrees: [{ value: 9, alter: 1, type: 'add' }] });
  expect(parseChord('N.C.')).toBeNull();
});

describe('a bar a reading was not sure of', () => {
  const twice = (first: boolean, second: boolean) =>
    checkPages([plain([bar(Q4), bar('G5:w', { sure: first })])], [plain([bar(Q4), bar('G5:w', { sure: second })])]).doubts.map((d) => [d.bar, d.reasons]);
  it('is let through when the other reading was sure and found the same', () => {
    expect(twice(false, true)).toEqual([]);
    expect(twice(true, false)).toEqual([]);
  });
  it('is asked about when neither was sure, equal or not', () => expect(twice(false, false)).toEqual([[1, ['unsure']]]));
});

describe('low trombone notes', () => {
  const low = (note: string) => reasons([bar(`${note}:w`)], 0, { name: 'Trombone', clef: 'bass' });
  it('allows the valve notes under E2', () => expect(low('C2')).not.toContain('range'));
  it('still sees what nobody writes', () => expect(low('G1')).toContain('range'));
});
