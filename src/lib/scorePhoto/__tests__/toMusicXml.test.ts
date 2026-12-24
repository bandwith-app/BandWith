import { describe, expect, it } from 'vitest';
import { parseMusicXml, readScore } from '../../musicxml';
import { joinPages } from '../score';
import { toMusicXml } from '../toMusicXml';
import { bar, page, part, plain } from './helpers';

const xml = (pages: Parameters<typeof joinPages>[0], o = {}) => toMusicXml(joinPages(pages), o);
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;
const Q4 = 'C5:q D5:q E5:q F5:q';

describe('MusicXML', () => {
  it('is well formed and keeps strange titles and words as text', () => {
    const out = xml([plain([bar('C5:w', { lyrics: ['<b>&"'] })], { name: 'A & B' })], { title: 'Rock <n> "Roll"' });
    expect(() => readScore(out)).not.toThrow();
    expect(out).toContain('<work-title>Rock &lt;n&gt; &quot;Roll&quot;</work-title>');
    expect(out).toContain('<text>&lt;b&gt;&amp;&quot;</text>');
  });
  it('gives the app its chords, key, meter and form back', () => {
    const chart = parseMusicXml(
      xml([
        plain(
          [
            bar(Q4, { chords: ['Bbmaj7@1', 'Gm7@3'], marks: ['rehearsal:A', 'repeat-start'] }),
            bar(Q4, { chords: ['Cm7@1'], marks: ['ending:1', 'repeat-end'] }),
            bar(Q4, { chords: ['F7#9/A@1'], marks: ['ending:2'] }),
          ],
          { key: -2 },
        ),
      ]),
      'x',
    );
    const text = JSON.stringify(chart);
    for (const c of ['Bb^7', 'G-7', 'C-7', 'F7#9/A', '"key":"Bb"', '"repeatStart":true', '"ending":2']) expect(text).toContain(c);
  });
  it('draws accidentals where they are needed and only there', () => {
    const out = xml([plain([bar('F#5!:q F#5:q F5!:q F5:q'), bar('F5:w')])]);
    expect(count(out, /<accidental>/g)).toBe(2);
    // The key has it already.
    expect(count(xml([plain([bar('F#5:w')], { key: 1 })]), /<accidental>/g)).toBe(0);
  });
  it('ties over the bar line without printing the sign again', () => {
    const out = xml([plain([bar('F#5!:w~'), bar('F#5:w')])]);
    expect(count(out, /<tie type="start"\/>/g)).toBe(1);
    expect(count(out, /<tie type="stop"\/>/g)).toBe(1);
    expect(count(out, /<accidental>/g)).toBe(1);
  });
  it('beams inside the beat and brackets a triplet once', () => {
    const out = xml([plain([bar('C5:e D5:e E5:e/3 F5:e/3 G5:e/3 C5:h')])]);
    expect(count(out, /<beam number="1">begin/g)).toBe(2);
    expect(count(out, /<tuplet type="start"/g)).toBe(1);
    expect(count(out, /<tuplet type="stop"/g)).toBe(1);
  });
  it('numbers a pick-up bar 0', () => {
    const out = xml([plain([bar('G4:q'), bar(Q4), bar('C5:h.')])]);
    expect(out).toContain('<measure number="0" implicit="yes">');
    expect(out).toContain('<measure number="1">');
  });
  it('writes two voices with a way back', () => {
    const out = xml([plain([bar(Q4, { voice2: ['C4:h', 'D4:h'] })])]);
    expect(count(out, /<backup>/g)).toBe(1);
    expect(count(out, /<voice>2<\/voice>/g)).toBe(2);
  });
  it('joins pages into one part, and draws one bar alone', () => {
    const pages = [plain([bar(Q4), bar(Q4)]), plain([bar('G4:w')], { time: null })];
    expect(count(xml(pages), /<measure /g)).toBe(3);
    const alone = xml(pages, { from: 2, to: 3 });
    expect(count(alone, /<measure /g)).toBe(1);
    expect(alone).toContain('<clef>');
    expect(alone).toContain('<step>G</step>');
  });
  it('closes the last ending after its bar', () => {
    const out = xml([plain([bar(Q4, { marks: ['ending:1', 'repeat-end'] }), bar(Q4, { marks: ['ending:2'] }), bar(Q4), bar(Q4)])]);
    const bars = out.split('</measure>');
    expect(bars[0]).toContain('<ending number="1" type="stop"/>');
    expect(bars[1]).toContain('<ending number="2" type="discontinue"/>');
    expect(count(out, /<ending /g)).toBe(4);
  });
  it('puts a chord symbol right before the note it stands on', () => {
    const out = xml([plain([bar('C5:h D5:q E5:q', { chords: ['C7@1', 'F7@3', 'G7@4.5'] })])]);
    expect(out).toMatch(/<\/note><harmony><root><root-step>F<\/root-step>[^]*?<\/harmony><note><pitch><step>D/);
    expect(count(out, /<offset>/g)).toBe(1);
  });
  it('prints the tempo once, over the first staff', () => {
    const out = xml([page([part([bar(Q4)], { tempo: 96 }), part([bar(Q4)], { name: 'Sax', tempo: 96 })])]);
    expect(count(out, /<metronome>/g)).toBe(1);
  });
  it('writes every staff', () => {
    const out = xml([page([part([bar(Q4)]), part([bar('C3:w')], { name: 'Trombone', clef: 'bass' })])]);
    expect(count(out, /<score-part /g)).toBe(2);
    expect(count(xml([page([part([bar(Q4)]), part([bar('C3:w')], { name: 'Trombone' })])], { only: 1 }), /<part id/g)).toBe(1);
  });
});
