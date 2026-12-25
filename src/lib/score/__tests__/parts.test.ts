import { describe, expect, it } from 'vitest';
import { musicXmlForm, parseMusicXml } from '../../musicxml';
import { unrollChart } from '../../unrollChart';
import { partXml, scoreBarIndex, scoreParts } from '../parts';
import { carryPlayers, instrumentOf, suggestPlayers } from '../players';

const bar = (n: number, inside: string) => `<measure number="${n}">${inside}</measure>`;
const note = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>`;
const rest = '<note><rest/><duration>4</duration></note>';
const chord = (step: string) => `<harmony><root><root-step>${step}</root-step></root><kind>major</kind></harmony>`;
const letter = (l: string) => `<direction placement="above"><direction-type><rehearsal>${l}</rehearsal></direction-type><staff>1</staff></direction>`;
const attrs = (extra = '') => `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${extra}</attributes>`;

/** Made up for this test: a trumpet in B♭, a bass, a part that only rests. */
const SCORE = `<?xml version="1.0"?><!-- <part id="P2">not a part</part> -->
<score-partwise version="4.0"><part-list><part-group type="start" number="1"/><score-part id="P1"><part-name>Trumpet in Bb 1</part-name></score-part><score-part id="P2"><part-name>Bass $1</part-name></score-part><part-group type="stop" number="1"/><score-part id="P10"><part-name></part-name></score-part></part-list>
<part id="P1">${bar(1, attrs('<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>') + letter('A') + chord('C') + note('D'))}${bar(2, chord('F') + note('E'))}${bar(3, letter('B') + '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>96</per-minute></metronome></direction-type></direction>' + chord('G') + note('F'))}</part>
<part id="P2">${bar(1, attrs() + note('C'))}${bar(2, note('F'))}${bar(3, letter('B2') + note('G'))}</part>
<part id="P10">${bar(1, attrs() + rest)}${bar(2, rest)}<measure number="3"/></part></score-partwise>`;

describe('scoreParts', () => {
  it('lists every part with its bars and its transposition', () => {
    expect(scoreParts(SCORE)).toEqual([
      { id: 'P1', index: 0, name: 'Trumpet in Bb 1', bars: 3, transpose: -2, staves: 1, plays: true },
      { id: 'P2', index: 1, name: 'Bass $1', bars: 3, transpose: 0, staves: 1, plays: true },
      { id: 'P10', index: 2, name: 'Part 3', bars: 3, transpose: 0, staves: 1, plays: false },
    ]);
  });
  it('refuses what is not a score', () => {
    expect(() => scoreParts('<html></html>')).toThrow('not-musicxml');
  });
});

describe('partXml', () => {
  it('keeps one part, still a valid score, and nothing of the others', () => {
    const one = partXml(SCORE, 'P2')!;
    expect(scoreParts(one).map((p) => [p.id, p.name, p.bars])).toEqual([['P2', 'Bass $1', 3]]);
    expect(one).not.toContain('Trumpet');
    expect(one).not.toContain('part-group');
  });
  it('gives the part the letters and tempo written over the top staff, once, and keeps its own', () => {
    const one = partXml(SCORE, 'P2')!;
    expect([...one.matchAll(/<rehearsal>(.*?)<\/rehearsal>/g)].map((m) => m[1])).toEqual(['A', 'B2']);
    expect(one.match(/<metronome>/g)).toHaveLength(1);
    // After the clef and key, before the first note.
    expect(one).toMatch(/<\/attributes><direction[^>]*><direction-type><rehearsal>A<\/rehearsal><\/direction-type><\/direction><note>/);
  });
  it('does not take the chords of another instrument', () => {
    expect(partXml(SCORE, 'P2')).not.toContain('<harmony>');
    expect(partXml(SCORE, 'P1')).toContain('<harmony>');
  });
  it('knows P1 from P10, and says when there is no such part', () => {
    expect(scoreParts(partXml(SCORE, 'P10')!).map((p) => p.id)).toEqual(['P10']);
    expect(partXml(SCORE, 'P7')).toBeNull();
    expect(partXml(SCORE, 'P.')).toBeNull();
  });
});

describe('following the leader', () => {
  const chart = parseMusicXml(SCORE);
  it('finds the measure of each chart cell', () => {
    const at = scoreBarIndex(chart, musicXmlForm(SCORE))!;
    expect(chart.sections.map((s) => s.bars.length)).toEqual([2, 1]);
    expect([at(0, 0), at(0, 1), at(1, 0)]).toEqual([0, 1, 2]);
    expect(at(1, 1)).toBeNull();
    expect(at(5, 0)).toBeNull();
  });
  it('steps over a pick-up bar and a bar split in two', () => {
    const split = SCORE.replace(/<part id="P\d+">(?=<m)/g, (p) => `${p}<measure number="0" implicit="yes">${note('C')}</measure>`).replace(/<measure number="3"/g, (m) => `<measure number="X1" implicit="yes">${note('E')}</measure>${m}`);
    const form = musicXmlForm(split);
    expect(form.measures).toEqual([1, 2, 4]);
    expect(scoreBarIndex(parseMusicXml(split), form)!(1, 0)).toBe(4);
  });
  it('reads the form of a score with no chord symbols, as an orchestra has', () => {
    const plain = SCORE.replace(/<harmony>.*?<\/harmony>/g, '');
    expect(() => parseMusicXml(plain)).toThrow('no-chords');
    const { chart: form, measures } = musicXmlForm(plain);
    expect(form.sections.map((s) => [s.label, s.bars.length])).toEqual([['A', 2], ['B', 1]]);
    expect(form.time).toBe('4/4');
    expect(form.bpm).toBe(96);
    expect(measures).toEqual([0, 1, 2]);
    expect(unrollChart(form)).toHaveLength(3);
  });
  it('does not follow a chart that is another one', () => {
    const form = musicXmlForm(SCORE);
    expect(scoreBarIndex({ ...chart, sections: chart.sections.slice(1) }, form)).toBeNull();
    expect(scoreBarIndex({ ...chart, sections: [chart.sections[1], chart.sections[0]] }, form)).toBeNull();
    expect(scoreBarIndex(null, form)).toBeNull();
  });
});

describe('who plays what', () => {
  it('reads instruments and chairs', () => {
    expect(instrumentOf('Violin II')).toEqual({ family: 'violin', chair: 2 });
    expect(instrumentOf('Clarinet in Bb 1')).toEqual({ family: 'clarinet', chair: 1 });
    expect(instrumentOf('Bass Clarinet')).toEqual({ family: 'bass-clarinet', chair: null });
    expect(instrumentOf('Sax contralto')).toEqual({ family: 'sax-alto', chair: null });
    expect(instrumentOf('Bass Trombone')?.family).toBe('bass-trombone');
    // Not a guitar's: the bass player's part.
    expect(instrumentOf('Bass Guitar')).toEqual({ family: 'bass', chair: null });
    expect(instrumentOf('Electric Guitar 2')).toEqual({ family: 'guitar', chair: 2 });
    expect(instrumentOf('Strings')).toBeNull();
    expect(instrumentOf(null)).toBeNull();
  });
  const parts = ['Alto Sax 1', 'Alto Sax 2', 'Trumpet 1', 'Trumpet 2', 'Trombone', 'Bass'].map((name) => ({ id: name, name }));
  it('gives each person one part, the chair they wrote first', () => {
    const got = suggestPlayers(parts, [
      { userId: 'leo', instrument: 'Sax' },
      { userId: 'nina', instrument: 'Trumpet' },
      { userId: 'maya', instrument: 'Trumpet 1' },
      { userId: 'sam', instrument: 'Bass · Band leader' },
      { userId: 'zoe', instrument: 'Alto sax' },
    ]);
    expect(got).toEqual({ 'Alto Sax 1': 'zoe', 'Alto Sax 2': 'leo', 'Trumpet 1': 'maya', 'Trumpet 2': 'nina', Bass: 'sam' });
  });
  it('leaves a part empty rather than guess', () => {
    expect(suggestPlayers(parts, [{ userId: 'a', instrument: 'Guitar' }, { userId: 'b', instrument: null }, { userId: 'c', instrument: 'Trumpet 3' }])).toEqual({});
  });
});

describe('the form of a score whose chords are not on its top part', () => {
  const measure = (n: string, inside: string, more = '') => `<measure number="${n}"${more}>${inside}</measure>`;
  const tempo = '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>92</per-minute></metronome></direction-type></direction>';
  const flat = '<attributes><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><transpose><chromatic>-2</chromatic></transpose></attributes>';
  const two = (top: string[], piano: string[], pickup = false) => {
    const ms = (list: string[]) => list.map((m, i) => measure(String(pickup ? i : i + 1), m, pickup && i === 0 ? ' implicit="yes"' : '')).join('');
    return `<score-partwise><part-list><score-part id="P1"><part-name>Trumpet</part-name></score-part><score-part id="P2"><part-name>Piano</part-name></score-part></part-list><part id="P1">${ms(top)}</part><part id="P2">${ms(piano)}</part></score-partwise>`;
  };
  const xml = two(
    [flat + letter('A') + tempo + note('D'), note('E'), letter('B') + '<direction><direction-type><segno/></direction-type></direction>' + note('F'), note('G') + '<direction><direction-type><words>D.S.</words></direction-type><sound dalsegno="segno"/></direction>'],
    [attrs() + chord('C') + note('C'), chord('F') + note('F'), chord('G') + note('G'), note('C')],
  );
  it('has the letters, the tempo and the signs written over the top part', () => {
    const { chart } = musicXmlForm(xml);
    expect(chart).toMatchObject({ bpm: 92, time: '4/4', key: 'C' });
    expect(chart.sections.map((s) => [s.label, s.bars.length])).toEqual([['A', 2], ['B', 2]]);
    expect(chart.sections[1].bars[0].segno).toBe(true);
    expect(chart.sections[1].bars[1].text).toBe('D.S.');
    expect(chart.sections[0].bars[1].chords).toEqual(['F']);
  });
  it('still lights the bars of the chart imported from the same file, which has no letters', () => {
    const chart = parseMusicXml(xml);
    expect(chart.sections).toHaveLength(1);
    const at = scoreBarIndex(chart, musicXmlForm(xml))!;
    expect([0, 1, 2, 3].map((b) => at(0, b))).toEqual([0, 1, 2, 3]);
    expect(scoreBarIndex({ ...chart, sections: [{ label: null, bars: chart.sections[0].bars.slice(1) }] }, musicXmlForm(xml))).toBeNull();
  });
  it('lights them also when the chart counts a pickup with a letter', () => {
    const up = two([flat + note('C'), note('D'), note('E')], [attrs() + letter('A') + note('C'), chord('C') + note('C'), chord('F') + note('D')], true);
    const chart = parseMusicXml(up);
    const form = musicXmlForm(up);
    expect([chart.sections[0].bars.length, form.chart.sections[0].bars.length]).toEqual([3, 2]);
    const at = scoreBarIndex(chart, form)!;
    expect([0, 1, 2].map((b) => at(0, b))).toEqual([0, 1, 2]);
    expect(form.charted).toEqual({ bars: [3], measures: [0, 1, 2] });
  });
  it('keeps what is written on the first of two dropped bars in a row', () => {
    const x = two([attrs() + note('C'), note('D'), note('E'), note('F')], [note('C'), note('D'), note('E'), note('F')])
      .replace(/<measure number="2">/, `<measure number="X1" implicit="yes">${letter('B')}<barline location="left"><repeat direction="forward"/></barline>`)
      .replace(/<measure number="3">/, '<measure number="X2" implicit="yes">');
    const { chart, measures } = musicXmlForm(x);
    expect(measures).toEqual([0, 3]);
    expect(chart.sections.map((s) => s.label)).toEqual([null, 'B']);
    expect(chart.sections[1].bars[0].repeatStart).toBe(true);
  });
  it('leaves the chord chart as it was: words written twice stay', () => {
    const say = '<direction><direction-type><words>Swing</words></direction-type></direction>';
    expect(parseMusicXml(two([note('C')], [attrs() + say + say + chord('C') + note('C')])).sections[0].bars[0].text).toBe('Swing Swing');
  });
  it('keeps a change of time written on a bar split in two', () => {
    const x = two([attrs() + note('C'), note('D'), note('E')], [note('C'), note('D'), note('E')]).replace(/<measure number="2">/g, '<measure number="X1" implicit="yes"><attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>');
    const { chart, measures } = musicXmlForm(x);
    expect(measures).toEqual([0, 2]);
    expect(chart.sections[0].bars[1].time).toBe('3/4');
  });
  it('keeps what is written on a pickup bar, on the bar next to it', () => {
    const up = two([flat + letter('A') + '<barline location="left"><repeat direction="forward"/></barline>' + note('C'), note('D'), note('E')], [attrs() + note('C'), chord('C') + note('C'), note('D')], true);
    const { chart, measures } = musicXmlForm(up);
    expect(measures).toEqual([1, 2]);
    expect(chart.sections.map((s) => s.label)).toEqual(['A']);
    expect(chart.sections[0].bars[0].repeatStart).toBe(true);
    expect(chart.key).toBe('C');
  });
  it('keeps the words written on two pickup bars in a row, and on the bar after', () => {
    const words = (w: string) => `<direction><direction-type><words>${w}</words></direction-type></direction>`;
    const up = (n: string, w: string) => `<measure number="${n}" implicit="yes">${words(w)}${note('C')}</measure>`;
    const x = two([attrs() + words('D.S. al Coda') + note('C'), note('D')], [note('C'), note('D')]).replace(/<measure number="1">/g, `${up('X1', 'Freely')}${up('X2', 'Drums in')}<measure number="1">`);
    expect(musicXmlForm(x).chart.sections[0].bars[0].text).toBe('Freely Drums in D.S. al Coda');
  });
});

describe('carryPlayers', () => {
  const was = { parts: [{ id: 'P1', name: 'Trumpet' }, { id: 'P2', name: 'Violin' }, { id: 'P3', name: 'Violin' }, { id: 'P4', name: 'Bass' }], players: { ann: 'P1', bo: 'P2', cy: 'P3', di: 'P4' } };
  it('goes by the name of the part: a flute added on top moves nobody', () => {
    expect(carryPlayers(was, [{ id: 'P1', name: 'Flute' }, { id: 'P2', name: 'Trumpet' }, { id: 'P3', name: 'Violin' }, { id: 'P4', name: 'Violin' }, { id: 'P5', name: 'Bass' }])).toEqual({ ann: 'P2', bo: 'P3', cy: 'P4', di: 'P5' });
  });
  it('keeps a part renamed for the same instrument, and gives nobody another one', () => {
    expect(carryPlayers(was, [{ id: 'P1', name: 'Trumpet in Bb' }, { id: 'P2', name: 'Oboe' }])).toEqual({ ann: 'P1' });
  });
});
