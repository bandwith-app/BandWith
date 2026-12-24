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
    const one = joinPages([plain([bar(Q4, { chords: ['Cmin7@1'] })])]).parts[0];
    const two = joinPages([plain([bar(Q4, { chords: ['C-7@1'] })])]).parts[0];
    expect(differences(one, 0, two, 0).reasons).toEqual([]);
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
    expect(s.parts[0].bars.map((b) => [b.time, ...b.marks])).toEqual([['4/4', 'rehearsal:A'], ['3/4']]);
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
  // Dec 24: both readings had the same wrong notes in a bar, and one of them had said it wasn't sure.
  it('is asked about when one of them says so, also when both found the same', () => {
    for (const [first, second] of [[false, true], [true, false], [false, false]]) expect(twice(first, second)).toEqual([[1, ['unsure']]]);
    expect(twice(true, true)).toEqual([]);
  });
});

describe('low trombone notes', () => {
  const low = (note: string) => reasons([bar(`${note}:w`)], 0, { name: 'Trombone', clef: 'bass' });
  it('allows the valve notes under E2', () => expect(low('C2')).not.toContain('range'));
  it('still sees what nobody writes', () => expect(low('G1')).toContain('range'));
});

describe('what the top of the page says is compared too', () => {
  const two = (a: object, b: object) => checkPages([plain([bar('C5:h.'), bar('D5:h.')], a)], [plain([bar('C5:h.'), bar('D5:h.')], b)]).doubts.map((d) => [d.bar, d.reasons.includes('signs'), d.turns]);
  it.each([
    ['meter', { time: '3/4' }, { time: '6/8' }, ['time']],
    ['key', { time: '3/4', key: 0 }, { time: '3/4', key: 1 }, ['key']],
    ['clef', { time: '3/4' }, { time: '3/4', clef: 'percussion' }, ['clef']],
  ])('%s', (_, a, b, turns) => expect(two(a, b)).toEqual([[0, true, turns]]));
  it('tempo, and a repeat sign', () => {
    expect(two({ time: '3/4', tempo: 'q=60' }, { time: '3/4', tempo: 'q=160' })).toEqual([[0, true, undefined]]);
    expect(checkPages([plain([bar(Q4), bar(Q4)])], [plain([bar(Q4), bar(Q4, { marks: ['repeat-end'] })])]).doubts.map((d) => d.reasons)).toEqual([['signs']]);
  });
  it('asks once, on the first staff, about what is everybody’s', () => {
    const both = (time: string) => page([part([bar('C5:h.')], { time }), part([bar('C3:h.')], { name: 'Trombone', clef: 'bass', time })]);
    expect(checkPages([both('3/4')], [both('6/8')]).doubts.map((d) => d.part)).toEqual([0]);
  });
});

describe('chords and words have a place', () => {
  const bars = (more: object) => [plain([bar(Q4, more)])];
  it('the same chord on another beat', () => {
    expect(checkPages(bars({ chords: ['C@3'] }), bars({ chords: ['C@4'] })).doubts.map((d) => d.reasons)).toEqual([['chords']]);
  });
  it('the same words one note later', () => {
    expect(checkPages(bars({ lyrics: ['love', 'me'] }), bars({ lyrics: ['', 'love', 'me'] })).doubts.map((d) => d.reasons)).toEqual([['words']]);
  });
  it('a tied note counted in one reading and skipped in the other is no difference', () => {
    const b = (lyrics: string[]) => [plain([bar('C5:h~ C5:q D5:q', { lyrics })])];
    expect(checkPages(b(['hel-', '', 'lo']), b(['hel-', 'lo'])).doubts).toEqual([]);
  });
  it('a symbol that is no chord writing', () => {
    expect(reasons([bar(Q4, { chords: ['C7xyz@1'] })])).toEqual(['symbol']);
    expect(reasons([bar(Q4, { chords: ['N.C.@1', 'C7alt@2', 'Bb6/9@3', 'F#m7(b5)/C@4'] })])).toEqual([]);
  });
});

it.each([
  ['Cma7', 'Cmaj7'], ['CMA7', 'Cmaj7'], ['CM7', 'Cmaj7'], ['C△7', 'Cmaj7'], ['C∆7', 'Cmaj7'], ['CΔ', 'Cmaj7'], ['C^7', 'Cmaj7'],
  ['C–7', 'Cm7'], ['C−7', 'Cm7'], ['Cmi7', 'Cm7'], ['CMI7', 'Cm7'], ['Cm(maj7)', 'CmM7'], ['C-Δ7', 'Cmmaj7'], ['Cma9', 'Cmaj9'], ['Cø', 'Cm7b5'],
])('%s is %s', (a, b) => {
  expect(chordKey(a)).toBe(chordKey(b));
  expect(parseChord(a)?.known).toBe(true);
  expect(chordKey(a)).not.toBe(chordKey('C7'));
});

it('a sign the reading writes in another way is kept, one it cannot be makes the bar unsure', () => {
  const of = (marks: string[]) => parseReading({ isMusic: true, parts: [{ name: '', clef: 'treble', key: 0, time: '4/4', tempo: 96, bars: [{ notes: ['C5:w'], voice2: [], chords: [], lyrics: [], marks, sure: true }] }] })!.parts[0];
  expect(of(['ending:1,2', 'key:+2', 'tempo:120', 'fermata:1']).bars[0]).toMatchObject({ marks: ['ending:1,2', 'key:2', 'tempo:q=120', 'fermata:1'], sure: true });
  expect(of(['time:3/7']).bars[0]).toMatchObject({ marks: [], sure: false });
  expect(of([]).tempo).toBe('q=96');
});

it('a tie into a bar and on inside it keeps the sign', () => {
  expect(reasons([bar('F#5!:w~'), bar('F#5:q~ F#5:q G5:h')], 1)).toEqual([]);
});

describe('the staves of the next page', () => {
  const names = (...n: string[]) => page(n.map((name) => part([bar('C5:w')], { name, time: null })));
  const parts = (...pages: ReturnType<typeof page>[]) => {
    const { score, doubts } = checkPages(pages, pages);
    return { names: score.parts.map((p) => p.name), notes: score.parts.map((p) => p.bars.map((b) => b.notes[0][0]).join('')), lines: doubts.filter((d) => d.reasons.includes('line')).map((d) => [d.part, d.bar]) };
  };
  it('shortened names are the same parts', () => {
    expect(parts(names('Violin I', 'Violin II', 'Flute'), names('Vln. I', 'Fl.'))).toEqual({ names: ['Violin I', 'Violin II', 'Flute'], notes: ['CC', 'CR', 'CC'], lines: [] });
    expect(parts(names('Trumpet in Bb', 'Alto Sax', 'Trombone', 'Cello'), names('Tpt.', 'A. Sx.', 'Tbn.', 'Vc.')).lines).toEqual([]);
  });
  it('no names, as many staves: in order', () => {
    expect(parts(names('Piano (right hand)', 'Piano (left hand)'), names('', ''))).toMatchObject({ notes: ['CC', 'CC'], lines: [] });
  });
  it('a guess is asked about: a staff less without a name, a name that was not there', () => {
    expect(parts(names('Flute', 'Oboe'), names('')).lines).toEqual([[0, 1]]);
    expect(parts(names('Flute', 'Oboe'), names('Flute', 'Oboe', 'Horn'))).toMatchObject({ notes: ['CC', 'CC', 'RC'], lines: [[2, 1]] });
    expect(parts(names('Violin I', 'Violin II', 'Flute'), names('Vln.', 'Fl.')).lines).toEqual([[0, 1]]);
  });
});

it('twelve full pages are compared in the time of a tap', () => {
  const long = Array.from({ length: 50 }, (_, i) => bar(`C5:e D5:e E5:e F${i % 2 ? '' : '#'}5!:e G5:e A5:e B5:e C${4 + (i % 3)}:e`));
  const pages = Array.from({ length: 12 }, () => plain(long, { time: null }));
  const from = performance.now();
  expect(checkPages(pages, pages).score.places).toHaveLength(600);
  expect(performance.now() - from).toBeLessThan(1500);
});

describe('nothing the second reading saw gets lost', () => {
  const voice = () => part([bar(Q4), bar(Q4)], { name: 'Voice' });
  const piano = () => part([bar('E4:w'), bar('F4:w')], { name: 'Piano', clef: 'treble' });
  it.each([
    ['second', [page([voice()])], [page([voice(), piano()])]],
    ['first', [page([voice(), piano()])], [page([voice()])]],
  ])('a staff only the %s reading has is there, and every bar of it is asked about', (_, a, b) => {
    const { score, doubts } = checkPages(a, b);
    expect(score.parts.map((p) => p.name)).toEqual(['Voice', 'Piano']);
    expect(score.parts[1].bars.map((x) => x.notes)).toEqual([['E4:w'], ['F4:w']]);
    expect(doubts.filter((d) => d.part === 1).map((d) => [d.bar, d.reasons])).toEqual([[0, ['missing']], [1, ['missing']]]);
  });
  it('a page only the second reading took for music is asked about', () => {
    const { score, doubts } = checkPages([page([], { isMusic: false })], [page([voice()])]);
    expect(score.parts).toHaveLength(1);
    expect(doubts.map((d) => d.bar)).toEqual([0, 1]);
  });
  it('a repeat goes with the first staff, not with another staff’s notes', () => {
    const two = (second: string, marks: string[]) => [page([part([bar(Q4, { marks }), bar(Q4)]), part([bar(second), bar('C3:w')], { name: 'Trombone', clef: 'bass' })])];
    const { doubts } = checkPages(two('C3:w', []), two('D3:w', ['repeat-end']));
    const lower = doubts.find((d) => d.part === 1)!;
    expect(lower.other!.marks).toEqual([]);
    expect(doubts.find((d) => d.part === 0)!.reasons).toContain('signs');
  });
  it('a word that goes on is not a word that ends', () => {
    const sung = (w: string) => [plain([bar('C5:h D5:h', { lyrics: [w, 'lo'] })])];
    expect(checkPages(sung('hel-'), sung('hel')).doubts[0]?.reasons).toEqual(['words']);
    expect(checkPages(sung('Hel-'), sung('hel-')).doubts).toEqual([]);
  });
});

describe('chord symbols in other ways of writing', () => {
  const read = (chords: string[]) => parseReading({ ...plain([]), parts: [{ ...part([bar(Q4)]), bars: [bar(Q4, { chords })] }] })!.parts[0].bars[0];
  it('Do Re Mi become C D E, when the page says so', () => {
    expect(read(['Do7@1', 'Sol7@2', 'La-7@3', 'Sib/Re@4']).chords).toEqual(['C7@1', 'G7@2', 'A-7@3', 'Bb/D@4']);
    expect(read(['Fa#m7@1']).chords).toEqual(['F#m7@1']);
  });
  it('alone, "Do7" could be two chords: it is asked about', () => {
    const b = read(['Do7@1']);
    expect(b.chords).toEqual(['Do7@1']);
    expect(parseChord('Do7')?.known).toBe(false);
    expect(parseChord('Do')?.known).toBe(false);
    expect(parseChord('Co7')?.known).toBe(true);
    expect(parseChord('Ddim7')?.known).toBe(true);
  });
  it('H is B, and then B is B flat', () => {
    expect(read(['H7@1', 'B@2', 'Bb7@3', 'Em/H@4']).chords).toEqual(['B7@1', 'Bb@2', 'Bb7@3', 'Em/B@4']);
    expect(read(['B7@1', 'Em/B@3']).chords).toEqual(['B7@1', 'Em/B@3']);
  });
  it('F chords are not Fa', () => {
    const f = ['Faug@1', 'Fadd9@2', 'Dm7@3', 'Ddim@4'];
    expect(read(f).chords).toEqual(f);
  });
  it('7M is a major seventh', () => {
    expect(chordKey('C7M')).toBe(chordKey('Cmaj7'));
    expect(chordKey('Cm7M')).toBe(chordKey('CmMaj7'));
    expect(chordKey('C7M')).not.toBe(chordKey('C7'));
    expect(chordKey('CM(7)')).toBe(chordKey('Cmaj7'));
    expect(chordKey('CmM(7)')).toBe(chordKey('CmMaj7'));
    expect(chordKey('CM(add9)')).toBe(chordKey('Cadd9'));
  });
  it.each([['C', 'Cx'], ['Cm7', 'Cm7?'], ['C', 'C/H'], ['C7', 'C7M']])('%s and %s are not the same', (a, b) => {
    expect(chordKey(a)).not.toBe(chordKey(b));
  });
});

describe('a page that gave trouble all over', () => {
  const bars = (n: number, unsure: number) => Array.from({ length: n }, (_, i) => bar(Q4, { sure: i >= unsure }));
  const asked = (n: number, unsure: number) => checkPages([plain(bars(n, unsure))], [plain(bars(n, unsure))]).doubts;
  it('is asked about bar by bar, also where both readings agree', () => {
    const doubts = asked(12, 6);
    expect(doubts).toHaveLength(12);
    expect(doubts[11].reasons).toEqual(['page']);
  });
  it('a page with a few doubtful bars, or a very short one, is not', () => {
    expect(asked(20, 6)).toHaveLength(6);
    expect(asked(4, 3)).toHaveLength(3);
  });
  it('the good page next to it stays out of it', () => {
    const pages = () => [plain(bars(12, 6)), plain(bars(12, 0))];
    expect(checkPages(pages(), pages()).doubts).toHaveLength(12);
  });
});
