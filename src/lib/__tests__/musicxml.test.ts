import { describe, expect, it } from 'vitest';
import { harmonyToken, parseMusicXml, readMusicXml, unzip } from '../musicxml';
import { chordLabel } from '../ireal';
import { parseXmlData } from '../xmlData';

// A made-up lead sheet (no real song): pick-up, two sections, repeat with
// endings, segno/coda, an empty bar, a melody note with a lyric.
const harmony = (step: string, kind: string, extra = '') =>
  `<harmony><root><root-step>${step.charAt(0)}</root-step>${step.includes('b') ? '<root-alter>-1</root-alter>' : ''}</root><kind>${kind}</kind>${extra}</harmony>`;

const SCORE = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work><work-title>Test Tune</work-title></work>
  <identification><creator type="composer">Doe Jane</creator></identification>
  <part-list><score-part id="P1"><part-name>Lead</part-name></score-part></part-list>
  <part id="P1">
    <measure number="0" implicit="yes"><note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration></note></measure>
    <measure number="1">
      <attributes><key><fifths>-3</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction><direction-type><rehearsal>A</rehearsal></direction-type><sound tempo="132"/></direction>
      <barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>
      ${harmony('Eb', 'major-seventh')}
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><lyric><text>secret words</text></lyric></note>
      ${harmony('C', 'minor-seventh')}
    </measure>
    <measure number="2">${harmony('F', 'dominant', '<degree><degree-value>9</degree-value><degree-alter>-1</degree-alter><degree-type>add</degree-type></degree>')}</measure>
    <measure number="3">
      <barline location="left"><ending number="1" type="start"/></barline>
      ${harmony('Bb', 'suspended-fourth', '<degree><degree-value>7</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree>')}
      <barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>
    </measure>
    <measure number="4"><barline location="left"><ending number="2" type="start"/></barline>${harmony('Eb', 'major-sixth')}</measure>
    <measure number="5"></measure>
    <measure number="6">
      <direction><direction-type><rehearsal>B</rehearsal></direction-type></direction>
      <direction><direction-type><segno/></direction-type></direction>
      <harmony><root><root-step>A</root-step></root><kind>half-diminished</kind><bass><bass-step>E</bass-step><bass-alter>-1</bass-alter></bass></harmony>
    </measure>
    <measure number="7">
      <direction><direction-type><words>D.S. al Coda</words></direction-type></direction>
      <direction><direction-type><coda/></direction-type></direction>
      <harmony><kind>none</kind></harmony>
      <barline location="right"><bar-style>light-heavy</bar-style></barline>
    </measure>
  </part>
</score-partwise>`;

const enc = new TextEncoder();

/** A minimal zip with stored entries (method 0), enough for the reader. */
const zip = (files: Record<string, string>) => {
  const parts: number[] = [];
  const central: number[] = [];
  const le = (n: number, len: number) => Array.from({ length: len }, (_, i) => (n >>> (8 * i)) & 0xff);
  for (const [name, content] of Object.entries(files)) {
    const nameB = Array.from(enc.encode(name));
    const data = Array.from(enc.encode(content));
    const offset = parts.length;
    parts.push(...le(0x04034b50, 4), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4));
    parts.push(...le(data.length, 4), ...le(data.length, 4), ...le(nameB.length, 2), ...le(0, 2), ...nameB, ...data);
    central.push(...le(0x02014b50, 4), ...le(20, 2), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4));
    central.push(...le(data.length, 4), ...le(data.length, 4), ...le(nameB.length, 2), ...le(0, 2), ...le(0, 2));
    central.push(...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(offset, 4), ...nameB);
  }
  const cdOffset = parts.length;
  const n = Object.keys(files).length;
  return new Uint8Array([
    ...parts,
    ...central,
    ...le(0x06054b50, 4), ...le(0, 2), ...le(0, 2), ...le(n, 2), ...le(n, 2), ...le(central.length, 4), ...le(cdOffset, 4), ...le(0, 2),
  ]);
};

/** One-entry zip with raw `data` (method 8 = deflated) and the uncompressed size it claims. */
const zipEntry = (name: string, data: Uint8Array, method: number, declared: number) => {
  const le = (n: number, len: number) => Array.from({ length: len }, (_, i) => (n >>> (8 * i)) & 0xff);
  const nameB = Array.from(enc.encode(name));
  const local = [...le(0x04034b50, 4), ...le(20, 2), ...le(0, 2), ...le(method, 2), ...le(0, 4), ...le(0, 4)];
  local.push(...le(data.length, 4), ...le(declared, 4), ...le(nameB.length, 2), ...le(0, 2), ...nameB);
  const central = [...le(0x02014b50, 4), ...le(20, 2), ...le(20, 2), ...le(0, 2), ...le(method, 2), ...le(0, 4), ...le(0, 4)];
  central.push(...le(data.length, 4), ...le(declared, 4), ...le(nameB.length, 2), ...le(0, 2), ...le(0, 2));
  central.push(...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4), ...nameB);
  const head = new Uint8Array(local);
  const tail = new Uint8Array([
    ...central,
    ...le(0x06054b50, 4), ...le(0, 2), ...le(0, 2), ...le(1, 2), ...le(1, 2), ...le(central.length, 4), ...le(head.length + data.length, 4), ...le(0, 2),
  ]);
  const out = new Uint8Array(head.length + data.length + tail.length);
  out.set(head);
  out.set(data, head.length);
  out.set(tail, head.length + data.length);
  return out;
};

const deflate = async (bytes: Uint8Array) =>
  new Uint8Array(await new Response(new Response(bytes as BlobPart).body!.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

describe('musicxml', () => {
  it('reads chords, form and details, never lyrics', () => {
    const chart = parseMusicXml(SCORE, 'test.musicxml');
    expect(chart).toMatchObject({ source: 'musicxml', file: 'test.musicxml', title: 'Test Tune', composer: 'Doe Jane', key: 'Eb', bpm: 132, time: '4/4' });
    expect(chart.sections.map((s) => s.label)).toEqual(['A', 'B']);
    const [a, b] = chart.sections;
    expect(a.bars.map((x) => x.chords)).toEqual([['Eb^7', 'C-7'], ['F7b9'], ['Bb7sus'], ['Eb6'], ['%']]);
    expect(a.bars[0].repeatStart).toBe(true);
    expect(a.bars[2]).toMatchObject({ ending: 1, repeatEnd: true });
    expect(a.bars[3].ending).toBe(2);
    expect(b.bars[0]).toMatchObject({ chords: ['Ah7/Eb'], segno: true });
    expect(b.bars[1]).toMatchObject({ chords: ['N.C.'], coda: true, final: true, text: 'D.S. al Coda' });
    expect(JSON.stringify(chart)).not.toContain('secret');
  });

  it('keeps fermatas and time changes as symbols', () => {
    const score = SCORE.replace(
      '<measure number="2">',
      '<measure number="2"><attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes><note><notations><fermata/></notations></note>',
    );
    const chart = parseMusicXml(score, 'test.musicxml');
    expect(chart.time).toBe('4/4');
    const bars = chart.sections.flatMap((s) => s.bars);
    expect(bars[1]).toMatchObject({ time: '3/4', fermata: true });
    expect(bars[0].time).toBeUndefined();
  });

  it('labels the chords like iReal ones', () => {
    const [h1, h2] = parseXmlData(`<x>${harmony('Ab', 'major-minor')}${harmony('C', 'diminished-seventh')}</x>`).getElementsByTagName('harmony');
    expect(chordLabel(harmonyToken(h1)!)).toBe('A♭m(maj7)');
    expect(chordLabel(harmonyToken(h2)!)).toBe('Cdim7');
  });

  it('a broken chord stays a short chord: no words of the code, no thousands of sharps', () => {
    const chord = (xml: string) => harmonyToken(parseXmlData(`<harmony><root><root-step>C</root-step>${xml}</harmony>`));
    for (const kind of ['constructor', '__proto__', 'toString']) {
      expect(chord(`</root><kind>${kind}</kind>`)).toBe('C');
      expect(chord(`</root><kind>${kind}</kind><degree><degree-value>7</degree-value><degree-type>add</degree-type></degree>`)).toBe('Cadd7');
    }
    expect(chord('<root-alter>1000000</root-alter></root><kind>major</kind>')).toBe('C###');
    expect(chord('<root-alter>-Infinity</root-alter></root><kind>major</kind>')).toBe('Cbbb');
  });

  it('refuses an .mxl with more files than any score has', async () => {
    const files = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`f${i}.txt`, '']));
    await expect(readMusicXml(zip({ ...files, 'score.xml': SCORE }), 'tune.mxl')).rejects.toThrow('too-large');
  });

  it('rejects files without a score or chords', () => {
    expect(() => parseMusicXml('<html/>')).toThrow('not-musicxml');
    expect(() => parseMusicXml('<score-partwise><part id="P1"><measure/></part></score-partwise>')).toThrow('no-chords');
  });

  it('opens a compressed .mxl through its container', async () => {
    const mxl = zip({
      'META-INF/container.xml': '<container><rootfiles><rootfile full-path="score/tune.musicxml"/></rootfiles></container>',
      'score/tune.musicxml': SCORE,
    });
    expect([...(await unzip(mxl)).keys()]).toEqual(['META-INF/container.xml', 'score/tune.musicxml']);
    const chart = await readMusicXml(mxl, 'tune.mxl');
    expect(chart.title).toBe('Test Tune');
    expect(chart.file).toBe('tune.mxl');
  });

  it('refuses an .mxl that expands past the cap before filling the memory', async () => {
    // Claims 30 MB: refused without inflating.
    await expect(unzip(zipEntry('score.xml', enc.encode('<x/>'), 0, 30 * 1024 * 1024))).rejects.toThrow('too-large');
    // Lies about its size (claims 100 bytes) and inflates to 21 MB: stopped while inflating.
    const bomb = await deflate(new Uint8Array(21 * 1024 * 1024));
    expect(bomb.length).toBeLessThan(100_000);
    await expect(unzip(zipEntry('score.xml', bomb, 8, 100))).rejects.toThrow('too-large');
    // A small deflated score still opens.
    const small = await deflate(enc.encode('<score-partwise/>'));
    expect(new TextDecoder().decode((await unzip(zipEntry('score.xml', small, 8, 17))).get('score.xml'))).toBe('<score-partwise/>');
  });

  it('reads plain bytes as XML', async () => {
    expect((await readMusicXml(enc.encode(SCORE))).sections).toHaveLength(2);
  });
});
