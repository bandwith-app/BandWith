/**
 * A checked score → MusicXML 4.0 (partwise), the one format the rest of the
 * app imports. Pitches stay as written on the page. Beams and accidentals are
 * worked out here, so any program draws the page the way it was printed.
 */
import { parseChord, splitChord, type ChordSymbol } from './chordSymbol';
import { barTicks, beatTicks, GROUP_OF, keyAlter, noteTicks, parseVoice, QUARTER, staffPlace, voiceTicks, type NoteItem } from './notes';
import { hasMark, markValue, type Bar, type Part, type Score } from './score';

const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const TYPE: Record<NoteItem['length'], string> = { w: 'whole', h: 'half', q: 'quarter', e: 'eighth', s: '16th', t: '32nd', x: '64th' };
const BEAMS: Partial<Record<NoteItem['length'], number>> = { e: 1, s: 2, t: 3, x: 4 };
const ACCIDENTAL: Record<number, string> = { [-2]: 'flat-flat', [-1]: 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };
const CLEF: Record<string, string> = {
  treble: '<sign>G</sign><line>2</line>',
  bass: '<sign>F</sign><line>4</line>',
  alto: '<sign>C</sign><line>3</line>',
  tenor: '<sign>C</sign><line>4</line>',
  treble8vb: '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>',
  percussion: '<sign>percussion</sign>',
};

const alterTag = (name: string, alter: number) => (alter ? `<${name}>${alter}</${name}>` : '');

function harmonyXml(symbol: string, offset: number): string {
  const at = offset ? `<offset>${offset}</offset>` : '';
  if (/^N\.?C\.?$/i.test(symbol)) return `<harmony><root><root-step text="">C</root-step></root><kind text="N.C.">none</kind>${at}</harmony>`;
  const c: ChordSymbol | null = parseChord(symbol);
  if (!c) return '';
  const degrees = c.degrees
    .map((d) => `<degree><degree-value>${d.value}</degree-value><degree-alter>${d.alter}</degree-alter><degree-type>${d.type}</degree-type></degree>`)
    .join('');
  const bass = c.bass ? `<bass><bass-step>${c.bass.step}</bass-step>${alterTag('bass-alter', c.bass.alter)}</bass>` : '';
  return `<harmony><root><root-step>${c.root.step}</root-step>${alterTag('root-alter', c.root.alter)}</root><kind text="${esc(c.text)}">${c.kind}</kind>${bass}${degrees}${at}</harmony>`;
}

interface Timed {
  n: NoteItem;
  at: number;
  ticks: number;
}

/** Notes under a beat are beamed inside their beat; a rest or a longer note ends the beam. */
function beamsOf(notes: readonly Timed[], beat: number): Map<number, string> {
  const out = new Map<number, string>();
  const close = (group: number[]) => {
    if (group.length < 2) return;
    const levels = group.map((i) => BEAMS[notes[i].n.length] ?? 0);
    group.forEach((i, k) => {
      let xml = '';
      for (let level = 1; level <= levels[k]; level++) {
        const left = k > 0 && levels[k - 1] >= level;
        const right = k < group.length - 1 && levels[k + 1] >= level;
        const value = left && right ? 'continue' : right ? 'begin' : left ? 'end' : k > 0 ? 'backward hook' : 'forward hook';
        xml += `<beam number="${level}">${value}</beam>`;
      }
      out.set(i, xml);
    });
  };
  let group: number[] = [];
  let groupBeat = -1;
  notes.forEach(({ n, at }, i) => {
    if (n.kind === 'grace') return;
    const beamed = n.kind === 'note' && !!BEAMS[n.length];
    const now = Math.floor(at / beat);
    if (!beamed || now !== groupBeat) {
      close(group);
      group = [];
      groupBeat = now;
    }
    if (beamed) group.push(i);
  });
  close(group);
  return out;
}

/** First and last note of every triplet (or other group), so the number is drawn once. */
function groupEnds(notes: readonly Timed[]): Map<number, 'start' | 'stop'> {
  const out = new Map<number, 'start' | 'stop'>();
  let start = -1;
  let sum = 0;
  let unit = 0;
  notes.forEach(({ n, ticks }, i) => {
    if (n.kind === 'grace') return;
    if (!n.group) {
      start = -1;
      return;
    }
    if (start < 0) {
      start = i;
      sum = 0;
      unit = Infinity;
    }
    sum += ticks;
    unit = Math.min(unit, ticks);
    // Whole once it holds the group's number of its shortest notes and lands back on the grid.
    if (Math.round(sum / unit) >= n.group && sum % (QUARTER / 8) === 0) {
      out.set(start, 'start');
      out.set(i, 'stop');
      start = -1;
    }
  });
  return out;
}

interface VoiceContext {
  number: 1 | 2;
  two: boolean;
  bar: Bar;
  div: (ticks: number) => number;
  /** place → the sign in force, shared by the voices of a bar. */
  signs: Map<number, number>;
  /** Pitches tied into this voice from the bar before ("place:alter"). */
  tiedIn: Set<string>;
  /** Note numbers (in the voice) drawn in the accent color. */
  color?: (index: number) => string | null;
  /** Chord symbols by the moment they stand on: written right before the note there. */
  chords?: { at: number; symbol: string }[];
}

function voiceXml(items: readonly NoteItem[], c: VoiceContext): { xml: string; ticks: number; tiedOut: Set<string> } {
  const full = barTicks(c.bar.time);
  let at = 0;
  const notes: Timed[] = items.map((n) => {
    const t = { n, at, ticks: noteTicks(n, full) };
    at += t.ticks;
    return t;
  });
  const beams = beamsOf(notes, beatTicks(c.bar.time));
  const groups = groupEnds(notes);
  const stem = c.two ? `<stem>${c.number === 1 ? 'up' : 'down'}</stem>` : '';
  let tied = c.tiedIn;
  let syllable = 0;
  let open = false;
  let xml = '';
  const chords = [...(c.chords ?? [])].sort((a, b) => a.at - b.at);
  notes.forEach(({ n, at: start, ticks }, i) => {
    // Many programs only look at where the symbol is in the file, so it goes
    // to its note; one that falls inside a longer note says how far in.
    while (n.kind !== 'grace' && chords.length && chords[0].at < start + ticks) {
      const { at: on, symbol } = chords.shift()!;
      xml += harmonyXml(symbol, c.div(Math.max(0, on - start)));
    }
    const color = c.color?.(i);
    const tag = color ? `<note color="${color}">` : '<note>';
    if (n.kind === 'bar-rest') {
      xml += `${tag}<rest measure="yes"/><duration>${c.div(ticks)}</duration><voice>${c.number}</voice></note>`;
      return;
    }
    const type = `<type>${TYPE[n.length]}</type>${'<dot/>'.repeat(n.dots)}`;
    const modification = n.group
      ? `<time-modification><actual-notes>${n.group}</actual-notes><normal-notes>${GROUP_OF[n.group]}</normal-notes></time-modification>`
      : '';
    const tuplet = groups.has(i) ? `<tuplet type="${groups.get(i)}"${groups.get(i) === 'start' ? ' bracket="yes"' : ''}/>` : '';
    if (n.kind === 'rest') {
      xml += `${tag}<rest/><duration>${c.div(ticks)}</duration><voice>${c.number}</voice>${type}${modification}${tuplet ? `<notations>${tuplet}</notations>` : ''}</note>`;
      tied = new Set();
      return;
    }
    const grace = n.kind === 'grace';
    const out = new Set<string>();
    n.pitches.forEach((p, k) => {
      const place = staffPlace(p);
      const id = `${place}:${p.alter}`;
      const stop = !grace && tied.has(id);
      const inForce = c.signs.get(place) ?? keyAlter(c.bar.key, p.step);
      // A tied note keeps its sign without printing it again.
      const needs = p.printed || (p.alter !== inForce && !stop);
      if (needs) c.signs.set(place, p.alter);
      if (n.tied) out.add(id);
      const ties = grace ? '' : `${stop ? '<tie type="stop"/>' : ''}${n.tied ? '<tie type="start"/>' : ''}`;
      const notations = `${stop ? '<tied type="stop"/>' : ''}${n.tied ? '<tied type="start"/>' : ''}${k === 0 ? tuplet : ''}`;
      let lyric = '';
      if (k === 0 && c.number === 1 && !grace && c.bar.lyrics.length && !stop) {
        const s = c.bar.lyrics[syllable++] ?? '';
        const word = s.replace(/-+$/, '');
        if (word) {
          const more = s.endsWith('-');
          lyric = `<lyric number="1"><syllabic>${open ? (more ? 'middle' : 'end') : more ? 'begin' : 'single'}</syllabic><text>${esc(word)}</text></lyric>`;
          open = more;
        }
      }
      xml +=
        tag +
        (grace ? '<grace/>' : '') +
        (k ? '<chord/>' : '') +
        `<pitch><step>${p.step}</step>${alterTag('alter', p.alter)}<octave>${p.octave}</octave></pitch>` +
        (grace ? '' : `<duration>${c.div(ticks)}</duration>`) +
        ties +
        `<voice>${c.number}</voice>${type}` +
        (needs ? `<accidental>${ACCIDENTAL[p.alter]}</accidental>` : '') +
        modification +
        stem +
        (k === 0 ? (beams.get(i) ?? '') : '') +
        (notations ? `<notations>${notations}</notations>` : '') +
        lyric +
        '</note>';
    });
    if (!grace) tied = out;
  });
  // Symbols past the last note of a bar that is too short.
  for (const { symbol } of chords) xml += harmonyXml(symbol, 0);
  return { xml, ticks: at, tiedOut: tied };
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** The coarsest grid that still holds every length of the score, so files stay readable. */
function gridOf(parts: readonly Part[]): number {
  let g = QUARTER;
  for (const part of parts) {
    for (const bar of part.bars) {
      const full = barTicks(bar.time);
      g = gcd(g, full);
      for (const v of [bar.notes, bar.voice2]) for (const n of parseVoice(v)) g = gcd(g, noteTicks(n, full));
      for (const c of bar.chords) g = gcd(g, Math.round((splitChord(c).beat - 1) * QUARTER));
    }
  }
  return g || QUARTER;
}

const JUMP_WORDS: Record<string, [string, string]> = {
  dc: ['D.C.', 'dacapo="yes"'],
  ds: ['D.S.', 'dalsegno="segno"'],
  'dc-coda': ['D.C. al Coda', 'dacapo="yes"'],
  'ds-coda': ['D.S. al Coda', 'dalsegno="segno"'],
  'dc-fine': ['D.C. al Fine', 'dacapo="yes"'],
  'ds-fine': ['D.S. al Fine', 'dalsegno="segno"'],
  'to-coda': ['To Coda', 'tocoda="coda"'],
  fine: ['Fine', 'fine="yes"'],
};

/** From this bar on, does a repeat sign come before another ending or section? The last ending has none: it is one bar long. */
function goesBack(bars: readonly Bar[], from: number): boolean {
  for (let k = from; k < bars.length; k++) {
    if (hasMark(bars[k], 'repeat-end')) return true;
    if (k > from && (markValue(bars[k], 'ending') || markValue(bars[k], 'rehearsal') || hasMark(bars[k], 'repeat-start'))) return false;
  }
  return false;
}

const above = (inner: string, sound = '') => `<direction placement="above"><direction-type>${inner}</direction-type>${sound ? `<sound ${sound}/>` : ''}</direction>`;

/** Shown when a page names no part. */
const FALLBACK_NAME = 'Part';

export interface MusicXmlOptions {
  title?: string | null;
  /** Only these bars (0-based, `to` not included): for drawing one doubtful bar. */
  from?: number;
  to?: number;
  only?: number;
  /** Color of a note: part, bar, note in the first voice. */
  color?: (part: number, bar: number, note: number) => string | null;
}

export function toMusicXml(score: Score, options: MusicXmlOptions = {}): string {
  const from = options.from ?? 0;
  const chosen = score.parts.map((part, index) => ({ part, index })).filter(({ index }) => options.only === undefined || index === options.only);
  const grid = gridOf(chosen.map((c) => c.part));
  const div = (ticks: number) => Math.round(ticks / grid);
  const title = options.title ?? score.title;
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="4.0">';
  if (title) xml += `<work><work-title>${esc(title)}</work-title></work>`;
  xml += '<identification><encoding><software>BandWith</software><supports element="accidental" type="yes"/><supports element="beam" type="yes"/></encoding></identification><part-list>';
  chosen.forEach(({ part, index }, k) => {
    xml += `<score-part id="P${k + 1}"><part-name>${esc(part.name || `${FALLBACK_NAME} ${index + 1}`)}</part-name></score-part>`;
  });
  xml += '</part-list>';

  chosen.forEach(({ part, index }, k) => {
    const to = Math.min(options.to ?? part.bars.length, part.bars.length);
    xml += `<part id="P${k + 1}">`;
    let tiedIn = [new Set<string>(), new Set<string>()];
    const first = part.bars[0];
    const pickup = !!first && voiceTicks(parseVoice(first.notes), barTicks(first.time)) < barTicks(first.time);
    let endingOpen: string | null = null;
    for (let i = from; i < to; i++) {
      const bar = part.bars[i];
      const before = i > from ? part.bars[i - 1] : null;
      const next = part.bars[i + 1];
      const implicit = i === 0 && pickup;
      xml += `<measure number="${pickup ? i : i + 1}"${implicit ? ' implicit="yes"' : ''}>`;

      let attributes = before ? '' : `<divisions>${div(QUARTER)}</divisions>`;
      if (!before || before.key !== bar.key) attributes += `<key><fifths>${bar.key}</fifths></key>`;
      if (!before || before.time !== bar.time) {
        const [beats, type] = bar.time.split('/');
        attributes += `<time><beats>${beats}</beats><beat-type>${type}</beat-type></time>`;
      }
      if (!before || before.clef !== bar.clef) attributes += `<clef>${CLEF[bar.clef] ?? CLEF.treble}</clef>`;

      const ending = markValue(bar, 'ending');
      const repeatStart = hasMark(bar, 'repeat-start');
      if (ending) endingOpen = ending;
      let left = '';
      if (repeatStart) left += '<bar-style>heavy-light</bar-style>';
      if (ending) left += `<ending number="${ending}" type="start"/>`;
      if (repeatStart) left += '<repeat direction="forward"/>';
      if (left) xml += `<barline location="left">${left}</barline>`;
      if (attributes) xml += `<attributes>${attributes}</attributes>`;

      const tempo = k > 0 ? null : markValue(bar, 'tempo') ?? (i === 0 && part.tempo ? String(part.tempo) : null);
      if (tempo) {
        xml += above(`<metronome><beat-unit>quarter</beat-unit><per-minute>${tempo}</per-minute></metronome>`, `tempo="${tempo}"`);
      }
      const letter = markValue(bar, 'rehearsal');
      if (letter) xml += above(`<rehearsal>${esc(letter)}</rehearsal>`);
      if (hasMark(bar, 'segno')) xml += above('<segno/>', 'segno="segno"');
      if (hasMark(bar, 'coda')) xml += above('<coda/>', 'coda="coda"');

      const signs = new Map<number, number>();
      const two = bar.voice2.length > 0;
      const upper = voiceXml(parseVoice(bar.notes), {
        number: 1,
        two,
        bar,
        div,
        signs,
        tiedIn: tiedIn[0],
        chords: bar.chords.map(splitChord).map(({ symbol, beat }) => ({ symbol, at: Math.max(0, Math.round((beat - 1) * QUARTER)) })),
        color: options.color && ((note) => options.color!(index, i, note)),
      });
      xml += upper.xml;
      let lowerTies = new Set<string>();
      if (two) {
        xml += `<backup><duration>${div(upper.ticks)}</duration></backup>`;
        const lower = voiceXml(parseVoice(bar.voice2), { number: 2, two, bar, div, signs, tiedIn: tiedIn[1].size ? tiedIn[1] : tiedIn[0] });
        xml += lower.xml;
        lowerTies = lower.tiedOut;
      }
      tiedIn = [upper.tiedOut, lowerTies];

      for (const [mark, [words, sound]] of Object.entries(JUMP_WORDS)) {
        if (hasMark(bar, mark)) xml += above(`<words>${words}</words>`, sound);
      }
      const repeatEnd = hasMark(bar, 'repeat-end');
      const last = i === part.bars.length - 1;
      const closes = endingOpen && (repeatEnd || last || (next && markValue(next, 'ending')) || !goesBack(part.bars, i));
      let right = '';
      if (repeatEnd || last || hasMark(bar, 'final')) right += '<bar-style>light-heavy</bar-style>';
      else if (hasMark(bar, 'double')) right += '<bar-style>light-light</bar-style>';
      if (closes) right += `<ending number="${endingOpen}" type="${repeatEnd ? 'stop' : 'discontinue'}"/>`;
      if (repeatEnd) right += '<repeat direction="backward"/>';
      if (right && (i < to - 1 || options.to === undefined || !last)) xml += `<barline location="right">${right}</barline>`;
      if (closes) endingOpen = null;
      xml += '</measure>';
    }
    xml += '</part>';
  });
  return `${xml}</score-partwise>\n`;
}
