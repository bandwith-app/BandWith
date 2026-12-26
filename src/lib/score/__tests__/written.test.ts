/**
 * Second read of 2.0 (Dec 26): a score saved at concert pitch gave a trumpet its notes as they sound with the chords
 * as a trumpet reads them, C over D. Its own page is all in the trumpet's pitch: the same page the same music gives
 * when it is saved transposed.
 */
import { describe, expect, it } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { musicXmlForm, parseMusicXmlSong } from '../../musicxml';
import { takeFrom } from '../../songPage/barMusic';
import { dress, link } from '../../songPage/score';
import { partXml } from '../parts';
import { drawnChords } from './drawnChords';

const chord = (s: string) => { const [, r, a, q, b] = s.match(/^([A-G])([b#]?)(m?)(?:\/([A-G]))?$/)!; return `<harmony><root><root-step>${r}</root-step>${a ? `<root-alter>${a === 'b' ? -1 : 1}</root-alter>` : ''}</root><kind>${q ? 'minor' : 'major'}</kind>${b ? `<bass><bass-step>${b}</bass-step></bass>` : ''}</harmony>`; };
/** "Eb4 F#5": half notes. */
const notes = (s: string) => s.split(' ').map((n) => { const [, p, a, o] = n.match(/^([A-G])(bb|b|x|#)?(\d)$/)!; const by = { bb: -2, b: -1, '#': 1, x: 2 }[a ?? ''] ?? 0; return `<note><pitch><step>${p}</step>${by ? `<alter>${by}</alter>` : ''}<octave>${o}</octave></pitch><duration>2</duration><type>half</type></note>`; }).join('');
const key = (n: number) => `<key><fifths>${n}</fifths></key>`;
const G = '<clef><sign>G</sign><line>2</line></clef>', F = '<clef><sign>F</sign><line>4</line></clef>';
const tr = (chromatic: number, diatonic: number, octaves = 0) => `<transpose><diatonic>${diatonic}</diatonic><chromatic>${chromatic}</chromatic>${octaves ? `<octave-change>${octaves}</octave-change>` : ''}</transpose>`;
const head = (k: string, clef = G, more = '') => `<attributes><divisions>1</divisions>${k}<time><beats>4</beats><beat-type>4</beat-type></time>${clef}${more}</attributes>`;
const file = (bars: string[], concert = false) => `<score-partwise version="4.0">${concert ? '<defaults><concert-score/></defaults>' : ''}<part-list><score-part id="P1"><part-name>Horn</part-name></score-part></part-list><part id="P1">${bars.map((b, i) => `<measure number="${i + 1}">${b}</measure>`).join('')}</part></score-partwise>`;
const page = (xml: string, own: SongChart = musicXmlForm(xml).chart) => dress(xml, link(xml, own, own.sections.reduce((n, s) => n + s.bars.length, 0))!, 'P1', { full: false, signs: true, room: () => 'm' })!.xml;
const plain = (x: string) => x.replace('<defaults></defaults>', '');
const chordsIn = (x: string) => [...x.matchAll(/<root-step>(\w)<\/root-step>(?:<root-alter>(-?1)<\/root-alter>)?/g)].map((m) => m[1] + (m[2] ? (m[2] === '1' ? '#' : 'b') : ''));
const pitches = (x: string) => [...x.matchAll(/<step>(\w)<\/step>(?:<alter>(-?\d)<\/alter>)?<octave>(\d)/g)].map((m) => m[1] + ({ '-2': 'bb', '-1': 'b', '1': '#', '2': 'x' }[m[2] ?? ''] ?? '') + m[3]);
const fifths = (x: string) => [...x.matchAll(/<fifths>(-?\d)/g)].map((m) => Number(m[1]));

/** The same eight bars for a B♭ trumpet: as they sound, and as it reads them. */
const SOUNDS = file([head(key(-3), G, tr(-2, -1)) + chord('Eb') + notes('G4 Bb4'), chord('Fm/C') + notes('Ab4 A4'), chord('G') + notes('B4 D5')], true);
const READS = file([head(key(-1), G, tr(-2, -1)) + chord('F') + notes('A4 C5'), chord('Gm/D') + notes('Bb4 B4'), chord('A') + notes('C#5 E5')]);

describe('a trumpet’s own page out of a score saved at concert pitch', () => {
  it('is the one the same music gives when it is saved transposed: notes, key, chords', () => {
    expect(plain(partXml(SOUNDS, 'P1')!)).toBe(partXml(READS, 'P1'));
    const own = musicXmlForm(SOUNDS).chart;
    expect(own.key).toBe('Eb');
    expect(plain(page(SOUNDS))).toBe(page(READS, own));
    expect(chordsIn(page(SOUNDS))).toEqual(['F', 'G', 'A']);
  });

  it('and what the engraver writes over the notes is that too, on the song page and in the parts of Live', async () => {
    const names = ['F', 'Gm/D', 'A'];
    expect(await drawnChords(page(SOUNDS))).toEqual(names);
    expect(await drawnChords(partXml(SOUNDS, 'P1')!)).toEqual(names);
  });

  it('My key on top moves notes and chords together', async () => {
    await drawnChords(SOUNDS);
    const lib = await import('opensheetmusicdisplay');
    const NOTES = 'C C# D Eb E F F# G Ab A Bb B'.split(' ');
    for (const by of [0, 2, -3]) {
      const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false });
      o.TransposeCalculator = new lib.TransposeCalculator();
      await o.load(partXml(SOUNDS, 'P1')!);
      o.Sheet.Transpose = by;
      o.render();
      const first = o.Sheet.SourceMeasures[0].VerticalSourceStaffEntryContainers[0].StaffEntries[0];
      const at = o.GraphicSheet.MeasureList[0][0].staffEntries[0].graphicalVoiceEntries[0].notes[0].sourceNote;
      const heard = (at.TransposedPitch ?? at.Pitch).getHalfTone() % 12;
      const said = lib.ChordSymbolContainer.calculateChordText(first.ChordContainers[0], by, o.Sheet.SourceMeasures[0].getKeyInstruction(0));
      // The part's first note is the third of its first chord: A over F.
      expect([by, NOTES[(heard + 8) % 12]]).toEqual([by, said.replace('♭', 'b').replace('♯', '#')]);
    }
  });

  it('a phrase taken from it sounds as it does on the record', () => {
    const want = { bars: 1, beats: 4, type: 4, fifths: -3, clef: 'G' as const };
    expect(takeFrom(SOUNDS, 'P1', 0, 1, want)!.up).toBe(takeFrom(READS, 'P1', 0, 1, want)!.up);
    expect(takeFrom(SOUNDS, 'P1', 0, 1, want)!.up).toBe(0);
  });

  it('past six sharps the key takes its other name, and its notes with it', () => {
    const x = partXml(file([head(key(5), G, tr(-2, -1)) + chord('B') + notes('D#5 A#4')], true), 'P1')!;
    expect([fifths(x), pitches(x), chordsIn(x)]).toEqual([[-5], ['F5', 'C5'], ['Db']]);
  });

  it('a tenor saxophone goes up its octave too, out of the bass clef', () => {
    const x = partXml(file([head(key(0), F, tr(-2, -1, -1)) + chord('C') + notes('C3 G3')], true), 'P1')!;
    expect([fifths(x), pitches(x), chordsIn(x)]).toEqual([[2], ['D4', 'A4'], ['D']]);
    expect(x).toContain('<sign>G</sign>');
  });

  it('a bass, a piano and drums are written as they were', () => {
    for (const more of ['', tr(0, 0, -1)]) expect(pitches(partXml(file([head(key(-3), F, more) + chord('Eb') + notes('Eb2 G2')], true), 'P1')!)).toEqual(['Eb2', 'G2']);
  });

  it('MusicXML 4 says it with <for-part>, clef and all', () => {
    const its = `<for-part><part-clef><sign>G</sign><line>2</line></part-clef><part-transpose><diatonic>-5</diatonic><chromatic>-9</chromatic></part-transpose></for-part>`;
    const x = partXml(file([head(key(0), F, its) + chord('C') + notes('C4 E4')], true), 'P1')!;
    expect([fifths(x), pitches(x), chordsIn(x)]).toEqual([[3], ['A4', 'C#5'], ['A']]);
    expect(x).toContain('<sign>G</sign>');
    expect(chordsIn(page(file([head(key(0), F, its) + chord('C') + notes('C4 E4')], true)))).toEqual(['A']);
  });
});

/** Clarinet in B♭, then the alto saxophone, over one C that holds: what each reads where it plays. */
describe('an instrument taken inside a bar', () => {
  const quarters = (s: string) => notes(s).replace(/<duration>2<\/duration><type>half/g, '<duration>1</duration><type>quarter');
  const alto = (k: string) => `<attributes>${k}${tr(-9, -5)}</attributes>`;
  const clarinet = (k: string) => head(k, G, tr(-2, -1));
  const back = (n: number) => `<backup><duration>${n}</duration></backup>`;
  /** The four quarters of bar 2, two for each, with what the file writes there; bar 3 is the alto's. */
  const score = (concert: boolean, two: (c: { chord: (s: string) => string; one: string; two: string; turn: string }) => string) => {
    const [c, cl, al] = concert ? [(s: string) => s, 'C5', 'C5'] : [(s: string) => s, 'D5', 'A5'];
    return file([clarinet(key(concert ? 0 : 2)) + chord(concert ? 'C' : 'D') + notes(`${cl} ${cl}`), two({ chord: (s) => chord(c(s)), one: quarters(`${cl} ${cl}`), two: quarters(`${al} ${al}`), turn: alto(concert ? '' : key(3)) }), notes(`${al} ${al}`)], concert);
  };
  const form = (xml: string) => musicXmlForm(xml).chart.sections.flatMap((s) => s.bars.map((b) => b.chords.join(' ')));
  const eachBar = (x: string) => x.split('<measure ').slice(1);

  for (const concert of [true, false]) {
    const [D, A] = concert ? ['C', 'C'] : ['D', 'A'];
    describe(concert ? 'saved at concert pitch' : 'saved as each reads it', () => {
      const middle = score(concert, (x) => x.chord(D) + x.one + x.turn + x.chord(A) + x.two);
      it('in the middle: before it the clarinet’s, after it the alto’s, and the band’s chart is in C', () => {
        const x = partXml(middle, 'P1')!;
        expect(eachBar(x).map(pitches)).toEqual([['D5', 'D5'], ['D5', 'D5', 'A5', 'A5'], ['A5', 'A5']]);
        expect(eachBar(x).map(chordsIn)).toEqual([['D'], ['D', 'A'], []]);
        expect(eachBar(x).map(fifths)).toEqual([[2], [3], []]);
        expect(form(middle)).toEqual(['C', 'C C', '%']);
      });
      it('on the song’s page a chord that holds is named again right there', () => {
        const own: SongChart = { ...musicXmlForm(middle).chart, key: 'C', sections: [{ label: null, bars: [{ chords: ['C'] }, { chords: ['%'] }, { chords: ['%'] }] }] };
        const x = page(middle, own);
        expect(eachBar(x).map(chordsIn)).toEqual([['D'], ['A'], []]);
        expect(eachBar(x)[1].replace(/<harmony>.*?<\/harmony>/, '|').split('|').map(pitches)).toEqual([['D5', 'D5'], ['A5', 'A5']]);
        // A new chord on each half: each one for who plays it.
        expect(eachBar(page(middle, { ...own, sections: [{ label: null, bars: [{ chords: ['C'] }, { chords: ['F', 'G'] }, { chords: ['C'] }] }] })).map(chordsIn)).toEqual([['D'], ['G', 'E'], ['A']]);
      });
      it('at the end of the bar: the bar is still the clarinet’s', () => {
        const last = score(concert, (x) => x.chord(D) + x.one + x.chord(D) + x.one + x.turn);
        const x = partXml(last, 'P1')!;
        expect(eachBar(x).map(pitches)).toEqual([['D5', 'D5'], ['D5', 'D5', 'D5', 'D5'], ['A5', 'A5']]);
        expect(eachBar(x).map(chordsIn)).toEqual([['D'], ['D', 'D'], []]);
        expect(form(last)).toEqual(['C', 'C C', '%']);
        const own: SongChart = { ...musicXmlForm(last).chart, key: 'C', sections: [{ label: null, bars: [{ chords: ['C'] }, { chords: ['%'] }, { chords: ['%'] }] }] };
        expect(eachBar(page(last, own)).map(chordsIn)).toEqual([['D'], [], ['A']]);
      });
      it('a second voice, written after it from the start of the bar, changes at the same moment', () => {
        const two = score(concert, (x) => x.chord(D) + x.one + x.turn + x.two + back(4) + x.one + x.chord(A) + x.two);
        expect(pitches(eachBar(partXml(two, 'P1')!)[1])).toEqual(['D5', 'D5', 'A5', 'A5', 'D5', 'D5', 'A5', 'A5']);
        expect(chordsIn(eachBar(partXml(two, 'P1')!)[1])).toEqual(['D', 'A']);
        expect(form(two)[1]).toBe('C C');
        // Said only in the second voice, it is the first one's too.
        const late = score(concert, (x) => x.chord(D) + x.one + x.chord(A) + x.two + back(4) + '<forward><duration>2</duration></forward>' + x.turn + x.two);
        expect(pitches(eachBar(partXml(late, 'P1')!)[1])).toEqual(['D5', 'D5', 'A5', 'A5', 'A5', 'A5']);
        expect(form(late)[1]).toBe('C C');
      });
      it('a chord written just before the change is of who plays from there, at the start of the bar and in the middle', () => {
        const start = score(concert, (x) => x.chord(A) + x.turn + x.two + x.two);
        expect(eachBar(partXml(start, 'P1')!).map(chordsIn)).toEqual([['D'], ['A'], []]);
        expect(form(start)).toEqual(['C', 'C', '%']);
        expect(eachBar(page(start)).map(chordsIn)).toEqual([['D'], ['A'], []]);
        const mid = score(concert, (x) => x.chord(D) + x.one + x.chord(A) + x.turn + x.two);
        expect(eachBar(partXml(mid, 'P1')!).map(chordsIn)).toEqual([['D'], ['D', 'A'], []]);
        expect(form(mid)).toEqual(['C', 'C C', '%']);
      });
      it('a chord put a touch before its bar is still of that bar’s instrument', () => {
        const early = (bars: string) => bars.replace('</harmony>', '<offset>-1</offset></harmony>');
        const x = file([clarinet(key(concert ? 0 : 2)) + early(chord(D)) + notes(concert ? 'C5 C5' : 'D5 D5')], concert);
        expect(chordsIn(partXml(x, 'P1')!)).toEqual(['D']);
        expect(form(x)).toEqual(['C']);
        const turn = score(concert, (y) => y.turn + early(y.chord(A)) + y.two + y.two);
        expect(eachBar(partXml(turn, 'P1')!).map(chordsIn)).toEqual([['D'], ['A'], []]);
        expect(form(turn)).toEqual(['C', 'C', '%']);
      });
      it('a chord put later than its place in the file is of who plays then', () => {
        const x = score(concert, (y) => y.chord(D) + y.chord(A).replace('</harmony>', '<offset>2</offset></harmony>') + y.one + y.turn + y.two);
        expect(chordsIn(eachBar(partXml(x, 'P1')!)[1])).toEqual(['D', 'A']);
        expect(form(x)[1]).toBe('C C');
      });
    });
  }

  it('the words of the song get the same chords', async () => {
    const said = (n: string, w: string) => n.replace(/<\/note>/g, `<lyric><syllabic>single</syllabic><text>${w}</text></lyric></note>`);
    const x = file([clarinet(key(2)) + chord('D') + said(notes('D5'), 'Slow') + alto(key(3)) + chord('A') + said(notes('A5'), 'tide')]);
    const { lyrics } = await parseMusicXmlSong(new TextEncoder().encode(x), 'tide.xml', { verse: 'Verse' });
    expect(lyrics).toBe('[C]Slow [C]tide');
    // The chord written before the change at its same moment, and one put before the bar it opens.
    const sung = async (bars: string[]) => (await parseMusicXmlSong(new TextEncoder().encode(file(bars)), 'tide.xml', { verse: 'Verse' })).lyrics;
    expect(await sung([clarinet(key(2)) + chord('D') + said(notes('D5 D5'), 'Slow'), chord('A') + alto(key(3)) + said(notes('A5 A5'), 'tide')])).toBe('[C]Slow Slow [C]tide tide');
    expect(await sung([clarinet(key(2)) + chord('D').replace('</harmony>', '<offset>-1</offset></harmony>') + said(notes('D5'), 'Slow')])).toBe('[C]Slow');
  });

  it('the engraver draws the new key and the new notes from there on', async () => {
    await drawnChords(READS);
    const lib = await import('opensheetmusicdisplay');
    const o = new lib.OpenSheetMusicDisplay(document.createElement('div'), { backend: 'svg', autoResize: false });
    await o.load(partXml(score(true, (x) => x.chord('C') + x.one + x.turn + x.chord('C') + x.two), 'P1')!);
    const heard = o.Sheet.SourceMeasures.map((m) => m.VerticalSourceStaffEntryContainers.map((c) => c.StaffEntries[0]?.VoiceEntries[0].Notes[0].Pitch.getHalfTone() % 12));
    expect(heard).toEqual([[2, 2], [2, 2, 9, 9], [9, 9]]);
    const at = o.Sheet.SourceMeasures.map((m) => m.VerticalSourceStaffEntryContainers.map((c) => c.StaffEntries[0]?.Instructions.map((x) => (x as unknown as { Key?: number }).Key)));
    expect(at).toEqual([[[], []], [[], [], [3], []], [[], []]]);
  });
});

describe('a player who changes instrument in the middle', () => {
  // Clarinet in B♭, then in A, then the flute: one C chord held under all of it.
  const reads = file([head(key(2), G, tr(-2, -1)) + chord('D') + notes('D5 F#5'), notes('D5 A5'), `<attributes>${key(-3)}${tr(-3, -2)}</attributes>` + notes('Eb5 G5'), `<attributes>${key(0)}${tr(0, 0)}</attributes>` + notes('C5 E5')]);
  const sounds = file([head(key(0), G, tr(-2, -1)) + chord('C') + notes('C5 E5'), notes('C5 G5'), `<attributes>${tr(-3, -2)}</attributes>` + notes('C5 E5'), `<attributes>${tr(0, 0)}</attributes>` + notes('C5 E5')], true);
  const own: SongChart = { ...musicXmlForm(reads).chart, key: 'C', sections: [{ label: null, bars: [{ chords: ['C'] }, { chords: ['%'] }, { chords: ['%'] }, { chords: ['C'] }] }] };

  it('the chords follow each change, and a held chord is named again for the new one', () => {
    expect(chordsIn(page(reads, own))).toEqual(['D', 'Eb', 'C']);
    // Where a new section opens with the sign for "the same chord" too.
    const [a] = own.sections;
    expect(chordsIn(page(reads, { ...own, sections: [{ label: null, bars: a.bars.slice(0, 2) }, { label: 'B', bars: a.bars.slice(2) }] }))).toEqual(['D', 'Eb', 'C']);
  });
  it('at concert pitch too: notes, keys and chords, with the key again where only the instrument changes', () => {
    const x = partXml(sounds, 'P1')!;
    expect([pitches(x), fifths(x)]).toEqual([['D5', 'F#5', 'D5', 'A5', 'Eb5', 'G5', 'C5', 'E5'], [2, -3, 0]]);
    expect(chordsIn(page(sounds, own))).toEqual(['D', 'Eb', 'C']);
  });
});
