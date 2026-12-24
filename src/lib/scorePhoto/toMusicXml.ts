/**
 * A checked score → MusicXML 4.0 (partwise), the one format the rest of the
 * app imports. Pitches stay as written on the page. Beams and accidentals are
 * worked out here, so any program draws the page the way it was printed.
 */
import { isNoChord, parseChord, splitChord, type ChordSymbol } from './chordSymbol';
import { barTicks, beatTicks, countTicks, GROUP_OF, keyAlter, midi, noteTicks, parseVoice, QUARTER, staffPlace, joinedOver, syllables, tiedInto, tiedOut, type NoteItem, type Pitch } from './notes';
import { hasMark, markValue, pickupTicks, type Bar, type Part, type Score } from './score';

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
  if (isNoChord(symbol)) return `<harmony><root><root-step text="">C</root-step></root><kind text="N.C.">none</kind>${at}</harmony>`;
  const c: ChordSymbol | null = parseChord(symbol);
  if (!c) return '';
  // Writing nobody can make sense of: the root and the text as printed, no invented notes.
  if (!c.known) return `<harmony><root><root-step>${c.root.step}</root-step>${alterTag('root-alter', c.root.alter)}</root><kind text="${esc(c.text)}">other</kind>${at}</harmony>`;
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

const timed = (items: readonly NoteItem[], full: number): Timed[] => {
  let at = 0;
  return items.map((n) => {
    const t = { n, at, ticks: noteTicks(n, full) };
    at += t.ticks;
    return t;
  });
};

/**
 * Which notes get a sharp, flat or natural printed ("voice:note:pitch"): the
 * ones that had it, and the ones that wouldn't be read right without. A sign
 * holds for the rest of the bar in both voices, so in time order.
 */
function signsOf(key: number, voices: readonly (readonly Timed[])[], into: readonly ReadonlySet<number>[]): Set<string> {
  const out = new Set<string>();
  const inForce = new Map<number, number>();
  const events = voices.flatMap((notes, v) => {
    const tied = tiedInto(notes.map((x) => x.n), into[v]);
    return notes.map(({ n, at }, i) => ({ n, at, v, i, tied: tied[i] }));
  });
  events.sort((a, b) => a.at - b.at || a.v - b.v || a.i - b.i);
  for (const { n, v, i, tied } of events) {
    n.pitches.forEach((p, k) => {
      const place = staffPlace(p);
      // A tied note keeps its sign without printing it again.
      if (!p.printed && (tied.has(midi(p)) || p.alter === (inForce.get(place) ?? keyAlter(key, p.step)))) return;
      inForce.set(place, p.alter);
      out.add(`${v}:${i}:${k}`);
    });
  }
  return out;
}

interface VoiceContext {
  number: 1 | 2;
  two: boolean;
  bar: Bar;
  div: (ticks: number) => number;
  signs: ReadonlySet<string>;
  /** Pitches tied into this voice from the bar before. */
  into: ReadonlySet<number>;
  /** Is this pitch of the last note tied over the bar line? */
  over: (pitch: number) => boolean;
  /** The word of each note, and whether the last one goes on ("hel-"). */
  words: readonly (string | null)[];
  open: boolean;
  /** Note numbers (in the voice) drawn in the accent color. */
  color?: (index: number) => string | null;
  /** Chord symbols by the moment they stand on: written right before the note there. */
  chords?: { at: number; symbol: string }[];
  /** Holds, by the number of the note or rest they stand over (grace notes don't count). */
  holds: ReadonlySet<number>;
}

function voiceXml(notes: readonly Timed[], c: VoiceContext): { xml: string; ticks: number; open: boolean } {
  const beams = beamsOf(notes, beatTicks(c.bar.time));
  const groups = groupEnds(notes);
  const ties = tiedInto(notes.map((x) => x.n), c.into);
  // Of a tied chord, only the notes that go on are tied: a tie that ends nowhere confuses other programs.
  const goesOn = (i: number, p: Pitch) => {
    if (!notes[i].n.tied) return false;
    const to = notes.slice(i + 1).find((x) => x.n.kind !== 'grace')?.n;
    if (!to) return c.over(midi(p));
    const held = new Set(to.pitches.map(midi));
    return held.has(midi(p)) || !notes[i].n.pitches.some((q) => held.has(midi(q)));
  };
  const stem = c.two ? `<stem>${c.number === 1 ? 'up' : 'down'}</stem>` : '';
  let open = c.open;
  let counted = 0;
  let xml = '';
  const chords = [...(c.chords ?? [])].sort((a, b) => a.at - b.at);
  notes.forEach(({ n, at: start, ticks }, i) => {
    // Many programs only look at where the symbol is in the file, so it goes
    // to its note; one that falls inside a longer note says how far in.
    while (n.kind !== 'grace' && chords.length && chords[0].at < start + ticks) {
      const { at: on, symbol } = chords.shift()!;
      xml += harmonyXml(symbol, c.div(Math.max(0, on - start)));
    }
    const hold = n.kind !== 'grace' && c.holds.has(++counted) ? '<fermata/>' : '';
    const color = c.color?.(i);
    const tag = color ? `<note color="${color}">` : '<note>';
    if (n.kind === 'bar-rest') {
      xml += `${tag}<rest measure="yes"/><duration>${c.div(ticks)}</duration><voice>${c.number}</voice>${hold ? `<notations>${hold}</notations>` : ''}</note>`;
      return;
    }
    const type = `<type>${TYPE[n.length]}</type>${'<dot/>'.repeat(n.dots)}`;
    const modification = n.group
      ? `<time-modification><actual-notes>${n.group}</actual-notes><normal-notes>${GROUP_OF[n.group]}</normal-notes></time-modification>`
      : '';
    const tuplet = groups.has(i) ? `<tuplet type="${groups.get(i)}"${groups.get(i) === 'start' ? ' bracket="yes"' : ''}/>` : '';
    if (n.kind === 'rest') {
      xml += `${tag}<rest/><duration>${c.div(ticks)}</duration><voice>${c.number}</voice>${type}${modification}${tuplet || hold ? `<notations>${tuplet}${hold}</notations>` : ''}</note>`;
      return;
    }
    const grace = n.kind === 'grace';
    n.pitches.forEach((p, k) => {
      const stop = !grace && ties[i].has(midi(p));
      const on = !grace && goesOn(i, p);
      const needs = c.signs.has(`${c.number - 1}:${i}:${k}`);
      const tie = grace ? '' : `${stop ? '<tie type="stop"/>' : ''}${on ? '<tie type="start"/>' : ''}`;
      const notations = `${stop ? '<tied type="stop"/>' : ''}${on ? '<tied type="start"/>' : ''}${k === 0 ? tuplet + hold : ''}`;
      let lyric = '';
      if (k === 0 && c.words[i]) {
        const s = c.words[i]!;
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
        tie +
        `<voice>${c.number}</voice>${type}` +
        (needs ? `<accidental>${ACCIDENTAL[p.alter]}</accidental>` : '') +
        modification +
        stem +
        (k === 0 ? (beams.get(i) ?? '') : '') +
        (notations ? `<notations>${notations}</notations>` : '') +
        lyric +
        '</note>';
    });
  });
  // Symbols past the last note of a bar that is too short.
  for (const { symbol } of chords) xml += harmonyXml(symbol, 0);
  const end = notes[notes.length - 1];
  return { xml, ticks: end ? end.at + end.ticks : 0, open };
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** The coarsest grid that still holds every length of the score, so files stay readable. */
function gridOf(parts: readonly Part[], pickup: number): number {
  let g = pickup ? gcd(QUARTER, pickup) : QUARTER;
  for (const part of parts) {
    for (const bar of part.bars) {
      const full = barTicks(bar.time);
      g = gcd(g, full);
      for (const v of [bar.notes, bar.voice2]) for (const n of parseVoice(v)) g = gcd(g, noteTicks(n, full));
      for (const c of bar.chords) g = gcd(g, Math.round((splitChord(c).beat - 1) * countTicks(bar.time)));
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

const UNIT: Record<string, string> = { w: 'whole', h: 'half', q: 'quarter', e: 'eighth', s: '16th' };
/** "q.=60": the note as printed, and how many quarters a minute that is for playing it. */
function tempoXml(tempo: string): string {
  const m = /^([whqes])(\.)?=(\d+)$/.exec(tempo) ?? /^()()(\d+)$/.exec(tempo);
  if (!m) return '';
  const unit = m[1] || 'q';
  const quarters = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 }[unit]! * (m[2] ? 1.5 : 1);
  return above(
    `<metronome><beat-unit>${UNIT[unit]}</beat-unit>${m[2] ? '<beat-unit-dot/>' : ''}<per-minute>${m[3]}</per-minute></metronome>`,
    `tempo="${Math.round(Number(m[3]) * quarters * 100) / 100}"`,
  );
}

/** "1-3" → "1,2,3": the endings this bracket is for. */
const endings = (v: string) => v.replace(/(\d)-(\d)/g, (_, a: string, b: string) => Array.from({ length: Math.max(1, Number(b) - Number(a) + 1) }, (_x, i) => Number(a) + i).join(','));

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
  const pickup = pickupTicks(score.parts);
  const grid = gridOf(chosen.map((c) => c.part), pickup);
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
    let into: Set<number>[] = [new Set(), new Set()];
    /** Of those, the ones that really come from the bar before, voice by voice. */
    let ends: Set<number>[] = [new Set(), new Set()];
    let wordOpen = false;
    let endingOpen: string | null = null;
    for (let i = from; i < to; i++) {
      const bar = part.bars[i];
      const before = i > from ? part.bars[i - 1] : null;
      const next = part.bars[i + 1];
      const implicit = i === 0 && pickup > 0;
      xml += `<measure number="${pickup ? i : i + 1}"${implicit ? ' implicit="yes"' : ''}>`;

      let attributes = before ? '' : `<divisions>${div(QUARTER)}</divisions>`;
      if (!before || before.key !== bar.key) attributes += `<key><fifths>${bar.key}</fifths></key>`;
      if (!before || before.time !== bar.time) {
        const [beats, type] = bar.time.split('/');
        attributes += `<time><beats>${beats}</beats><beat-type>${type}</beat-type></time>`;
      }
      if (!before || before.clef !== bar.clef) attributes += `<clef>${CLEF[bar.clef] ?? CLEF.treble}</clef>`;

      const printed = markValue(bar, 'ending');
      const ending = printed && endings(printed);
      const repeatStart = hasMark(bar, 'repeat-start');
      if (ending) endingOpen = ending;
      let left = '';
      if (repeatStart) left += '<bar-style>heavy-light</bar-style>';
      if (ending) left += `<ending number="${ending}" type="start"/>`;
      if (repeatStart) left += '<repeat direction="forward"/>';
      if (left) xml += `<barline location="left">${left}</barline>`;
      if (attributes) xml += `<attributes>${attributes}</attributes>`;

      // Over the first staff, as on paper: they count for all of them.
      if (k === 0) {
        const tempo = markValue(bar, 'tempo');
        if (tempo) xml += tempoXml(tempo);
        const letter = markValue(bar, 'rehearsal');
        if (letter) xml += above(`<rehearsal>${esc(letter)}</rehearsal>`);
        if (hasMark(bar, 'segno')) xml += above('<segno/>', 'segno="segno"');
        if (hasMark(bar, 'coda')) xml += above('<coda/>', 'coda="coda"');
      }

      // "A whole bar of rest" is as long as the bar is, also when it is a pick-up.
      const full = implicit ? pickup : barTicks(bar.time);
      const upperItems = parseVoice(bar.notes);
      const upperNotes = timed(upperItems, full);
      const lowerNotes = timed(parseVoice(bar.voice2), full);
      const two = lowerNotes.length > 0;
      const intoLower = into[1].size ? into[1] : into[0];
      const signs = signsOf(bar.key, [upperNotes, lowerNotes], [into[0], intoLower]);
      const counted = upperItems.filter((n) => n.kind !== 'grace').length;
      const holds = new Set(bar.marks.filter((m) => m === 'fermata' || m.startsWith('fermata:')).map((m) => Math.min(counted, Number(m.slice(8)) || counted)));
      const voices = [upperItems, lowerNotes.map((x) => x.n)];
      const after = next ? [parseVoice(next.notes), parseVoice(next.voice2)] : [];
      const joins = joinedOver(voices, after);
      const sounds = new Set(after.flatMap((v) => v.find((n) => n.kind !== 'grace')?.pitches.map(midi) ?? []));
      // Tied to nothing at all (a page that wasn't photographed, a misread note): as it is written.
      const over = (v: number) => (pitch: number) => joins.some((x) => x.from === v && x.pitch === pitch) || ![...tiedOut(voices[v])].some((m) => sounds.has(m));
      const common = { two, bar, div, signs };
      const upper = voiceXml(upperNotes, {
        ...common,
        number: 1,
        into: ends[0],
        over: over(0),
        words: syllables(upperItems, bar.lyrics, into[0]),
        open: wordOpen,
        holds,
        chords: bar.chords.map(splitChord).map(({ symbol, beat }) => ({ symbol, at: Math.max(0, Math.round((beat - 1) * countTicks(bar.time))) })),
        color: options.color && ((note) => options.color!(index, i, note)),
      });
      wordOpen = upper.open;
      xml += upper.xml;
      if (two) {
        if (upper.ticks) xml += `<backup><duration>${div(upper.ticks)}</duration></backup>`;
        xml += voiceXml(lowerNotes, { ...common, number: 2, into: ends[1], over: over(1), words: [], open: false, holds: new Set() }).xml;
      }
      into = voices.map(tiedOut);
      ends = [0, 1].map((v) => new Set(joins.filter((x) => x.to === v).map((x) => x.pitch)));

      for (const [mark, [words, sound]] of Object.entries(JUMP_WORDS)) {
        if (k === 0 && hasMark(bar, mark)) xml += above(`<words>${words}</words>`, sound);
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
