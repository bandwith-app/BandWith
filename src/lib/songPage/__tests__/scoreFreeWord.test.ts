/** A free word written over one part of a digital score is that part's: the others never get it, and nobody reads it twice. */
import { describe, expect, it } from 'vitest';
import { dress, formOf, link } from '../score';
import { parseMusicXml } from '@/lib/musicxml';

const o = { full: false, signs: true, room: () => 'm' };
const word = (w: string) => `<direction placement="above"><direction-type><words>${w}</words></direction-type></direction>`;
const note = '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type></note>';
const chord = '<harmony><root><root-step>C</root-step></root><kind>major</kind></harmony>';
const measure = (i: number, said: Record<number, string>, head = '') => `<measure number="${i + 1}">${i ? '' : '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'}${said[i] ? word(said[i]) : ''}${head}${note}</measure>`;
const part = (id: string, said: Record<number, string>, head = '') => `<part id="${id}">${[0, 1, 2, 3].map((i) => measure(i, said, head)).join('')}</part>`;
const score = (top: Record<number, string>, low: Record<number, string>) =>
  `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Voice</part-name></score-part><score-part id="P2"><part-name>Bass</part-name></score-part></part-list>${part('P1', top, chord)}${part('P2', low)}</score-partwise>`;
/** Every place a part's page says `w`: in the notes, and over the bars. */
const said = (xml: string, partId: string, w: string, own: ReturnType<typeof formOf>) => {
  const d = dress(xml, link(xml, own, 4)!, partId, o)!;
  return d.xml.split(w).length - 1 + [...d.over.values()].flatMap((v) => [v.label ?? '', ...v.cues, ...v.end]).filter((t) => t.includes(w)).length;
};

describe('a free word over one part', () => {
  const xml = score({ 1: 'Whisper' }, { 2: 'Muted' });
  const charts = [['the score alone', null], ['the chart read from the file', parseMusicXml(xml)], ['the form of the score', formOf(xml)]] as const;
  it.each(charts)('%s: each part reads its own, once', (_, own) => {
    expect(said(xml, 'P1', 'Whisper', own)).toBe(1);
    expect(said(xml, 'P2', 'Whisper', own)).toBe(0);
    expect(said(xml, 'P2', 'Muted', own)).toBe(1);
    expect(said(xml, 'P1', 'Muted', own)).toBe(0);
  });
});
