import { describe, expect, it } from 'vitest';
import type { SongChart } from '../ireal';
import { parseMusic } from '../ireal';
import { musicXmlForm, parseMusicXml } from '../musicxml';
import { buildTimeline } from '../playhead';
import { dress, link } from '../songPage/score';
import { unrollChart } from '../unrollChart';

/*
 * A repeat's end is written with the same thin and thick lines as the end of the song
 * (<bar-style>light-heavy</bar-style>): with <repeat direction="backward"/> beside it, it is not one.
 * Every song here is made up: one chord a bar, so the order played reads as letters.
 */
interface Bar { c: string; mark?: string; open?: true; close?: true; final?: true; ending?: string; sign?: 'segno' | 'coda'; words?: string }

const START = '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>';
const measure = (b: Bar, i: number) => {
  const sign = (x: string) => `<direction placement="above"><direction-type>${x}</direction-type></direction>`;
  const right = `${b.close || b.final ? '<bar-style>light-heavy</bar-style>' : ''}${b.ending && b.close ? `<ending number="${b.ending}" type="stop"/>` : ''}${b.close ? '<repeat direction="backward"/>' : ''}`;
  return `<measure number="${i + 1}">${b.open ? START : ''}${b.ending ? `<barline location="left"><ending number="${b.ending}" type="start"/></barline>` : ''}${
    i ? '' : '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'
  }${b.mark ? sign(`<rehearsal>${b.mark}</rehearsal>`) : ''}${b.sign ? sign(`<${b.sign}/>`) : ''}<harmony><root><root-step>${b.c}</root-step></root><kind>major</kind></harmony>${
    '<note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>'
  }${b.words ? sign(`<words>${b.words}</words>`) : ''}${right ? `<barline location="right">${right}</barline>` : ''}</measure>`;
};
const score = (...bars: Bar[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>Pier Nine</work-title></work><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1">${bars.map(measure).join('')}</part></score-partwise>`;

const played = (c: SongChart) => unrollChart(c).map((b) => b.chords[0]).join(' ');
/** What Live follows. */
const followed = (chart: SongChart) => buildTimeline({ chart, bpm: 100, timeSignature: '4/4' })?.bars.length;

const SECTIONS = score(
  { c: 'C', mark: 'Verse', open: true }, { c: 'D', close: true },
  { c: 'E', mark: 'Chorus', open: true }, { c: 'F', close: true },
  { c: 'G', mark: 'Outro' }, { c: 'A', final: true },
);
const ENDINGS = score(
  { c: 'C', mark: 'Verse', open: true }, { c: 'D', ending: '1', close: true }, { c: 'E', ending: '2', close: true }, { c: 'F', ending: '3' },
  { c: 'G', mark: 'Chorus' }, { c: 'A', final: true },
);
/** Some programs close the last ending with a repeat too. */
const SECOND_CLOSED = score(
  { c: 'C', mark: 'Verse', open: true }, { c: 'D', ending: '1', close: true }, { c: 'E', ending: '2', close: true },
  { c: 'G', mark: 'Chorus' }, { c: 'A', final: true },
);
const LAST = score({ c: 'C', mark: 'Verse' }, { c: 'D' }, { c: 'E', mark: 'Chorus', open: true }, { c: 'F', close: true });
const CODA = score(
  { c: 'C', mark: 'Verse', open: true }, { c: 'D', close: true },
  { c: 'E', mark: 'Chorus', sign: 'coda' }, { c: 'F', words: 'D.C. al Coda' },
  { c: 'G', mark: 'Coda', sign: 'coda' }, { c: 'A', final: true },
);
const SONGS: [string, string, string][] = [
  ['repeats, then more sections', SECTIONS, 'C D C D E F E F G A'],
  ['1st, 2nd and 3rd endings, then a section', ENDINGS, 'C D C E C F G A'],
  ['1st and 2nd endings, both closed by a repeat, then a section', SECOND_CLOSED, 'C D C E G A'],
  ['a last bar that is a repeat', LAST, 'C D E F E F'],
  ['a repeat, then D.C. al Coda', CODA, 'C D C D E F C D E G A'],
];

describe('a MusicXML barline that repeats is not the end of the song', () => {
  it.each(SONGS)('%s: plays to its end', (_, xml, order) => {
    const { chart } = musicXmlForm(xml);
    expect(played(chart)).toBe(order);
    expect(played(parseMusicXml(xml))).toBe(order);
    expect(followed(chart)).toBe(order.split(' ').length);
  });

  it('reads each barline as what it is', () => {
    const bars = musicXmlForm(SECTIONS).chart.sections.flatMap((s) => s.bars);
    expect(bars.map((b) => (b.repeatEnd ? ':' : '') + (b.final ? '|' : ''))).toEqual(['', ':', '', ':', '', '|']);
  });

  it('whichever comes first in the file, the lines or the repeat', () => {
    const swapped = SECTIONS.replace(/(<bar-style>light-heavy<\/bar-style>)(<repeat direction="backward"\/>)/g, '$2$1');
    expect(swapped).not.toBe(SECTIONS);
    expect(musicXmlForm(swapped).chart).toEqual(musicXmlForm(SECTIONS).chart);
  });

  it('a pickup measure that closes a repeat leaves the bar before a repeat, not the end', () => {
    const xml = SECTIONS.replace(
      /(<measure number="2">.*?)<barline location="right">.*?<\/barline><\/measure>/,
      '$1</measure><measure number="X1" implicit="yes"><note><rest/><duration>1</duration></note><barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline></measure>',
    );
    expect(xml).toContain('implicit="yes"');
    expect(played(musicXmlForm(xml).chart)).toBe('C D C D E F E F G A');
  });
});

describe('charts saved before the fix', () => {
  /** As the reader used to save them: every repeat's end was also the song's. */
  const saved = (c: SongChart): SongChart => ({ ...c, sections: c.sections.map((s) => ({ ...s, bars: s.bars.map((b) => (b.repeatEnd ? { ...b, final: true } : b)) })) });

  it.each(SONGS)('%s: plays to its end, with nothing saved again', (_, xml, order) => {
    const chart = saved(parseMusicXml(xml)), before = JSON.stringify(chart);
    expect(played(chart)).toBe(order);
    expect(followed(chart)).toBe(order.split(' ').length);
    expect(JSON.stringify(chart)).toBe(before);
  });

  it.each(SONGS)('%s: still follows its score', (_, xml, order) => {
    expect(link(xml, saved(parseMusicXml(xml)), order.split(' ').length)?.follows).toBe(true);
  });
});

describe('what stays as it was', () => {
  const ireal = (music: string): SongChart => ({ v: 1, source: 'ireal', title: 'x', time: '4/4', sections: parseMusic(music).sections });

  it('an iReal Z after a } is the end: what is written after it is not played', () => {
    const c = ireal('{*AC |D }Z*BE |F Z');
    expect(c.sections[0].bars[1]).toMatchObject({ repeatEnd: true, final: true });
    expect(played(c)).toBe('C D C D');
  });

  it('a plain final barline in the middle of a score is the end', () => {
    expect(played(musicXmlForm(score({ c: 'C' }, { c: 'D', final: true }, { c: 'E' })).chart)).toBe('C D');
  });

  it.each(SONGS)('%s: written out by the app and read again, it plays the same', (_, xml, order) => {
    const { chart } = musicXmlForm(xml), n = order.split(' ').length;
    // Written short, a coda and its D.C. are drawn by the app over the page, not written in the file.
    for (const full of xml === CODA ? [true] : [false, true]) {
      const again = dress(xml, link(xml, chart, n)!, 'P1', { full, signs: true, room: () => '' })!.xml;
      expect(unrollChart(musicXmlForm(again).chart)).toHaveLength(n);
    }
  });
});
