/**
 * A digital score with several parts (MusicXML): which parts it has, one
 * part on its own for the person who plays it, and where each of its bars
 * is in the song's chart, so the part follows the leader like the chords do.
 *
 * Pure: text in, text and plain data out. The drawing is ScoreSheet's.
 */
import { putFor, tagsOf, without } from './tags';
import { asPlayerReads } from './written';
import { readScore } from '../musicxml';
import type { Anchor } from './move';
import type { SongChart } from '../ireal';
import type { XmlElement } from '../xmlData';

export interface ScorePart {
  /** The file's own id for it ("P1"): what an assignment refers to. */
  id: string;
  name: string;
  /** Position in the score, from 0. */
  index: number;
  bars: number;
  /** Written to sounding, in semitones: -2 for a B♭ trumpet, 0 at concert pitch. */
  transpose: number;
  /** Staves drawn for it (a piano has 2). */
  staves: number;
  /** False when it only rests. */
  plays: boolean;
}

const MAX_PARTS = 100;
const MAX_NAME = 60;

const kids = (el: XmlElement, name: string) => el.children.filter((c) => c.nodeName === name);
const kidText = (el: XmlElement | undefined, name: string) => (el ? (kids(el, name)[0]?.textContent.trim() ?? '') : '');
const whole = (s: string) => {
  const n = Math.round(Number(s));
  return Number.isFinite(n) ? n : 0;
};

/** The parts of a score, in its order. Throws like readScore ('not-musicxml', 'too-large'). */
export function scoreParts(xml: string): ScorePart[] {
  const score = readScore(xml);
  const list = kids(score, 'part-list')[0];
  const names = new Map((list ? kids(list, 'score-part') : []).map((p) => [p.getAttribute('id') ?? '', kidText(p, 'part-name') || kidText(p, 'part-abbreviation')]));
  return kids(score, 'part')
    .slice(0, MAX_PARTS)
    .map((part, index) => {
      const id = part.getAttribute('id') ?? '';
      const measures = kids(part, 'measure');
      const first = measures.flatMap((m) => kids(m, 'attributes'));
      const tr = first.flatMap((a) => kids(a, 'transpose'))[0];
      return {
        id,
        index,
        name: (names.get(id) ?? '').replace(/\s+/g, ' ').slice(0, MAX_NAME) || `Part ${index + 1}`,
        bars: measures.length,
        transpose: tr ? whole(kidText(tr, 'chromatic')) + 12 * whole(kidText(tr, 'octave-change')) : 0,
        staves: Math.max(1, ...first.map((a) => whole(kidText(a, 'staves')))),
        plays: measures.some((m) => kids(m, 'note').some((n) => !kids(n, 'rest').length)),
      };
    })
    .filter((p) => p.id && p.bars > 0);
}

// ── One part on its own ──

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ID = (id: string) => `(?=\\s)(?=[^>]*\\sid\\s*=\\s*["']${escapeRe(id)}["'])`;
/** Marks for the whole band that notation apps write once, over the top staff. */
const SHARED = /<(?:rehearsal|metronome|segno|coda)[\s/>]|<sound\s[^<>]*(?:tempo|dacapo|dalsegno|fine|tocoda)\s*=/;
/** What makes two marks the same kind: a part with its own keeps its own. */
const kindOf = (d: string) =>
  ['rehearsal', 'metronome', 'segno', 'coda'].find((k) => new RegExp(`<${k}[\\s/>]`).test(d)) ?? 'sound';

const sharedMarks = (measure: string) => tagsOf(measure, 'direction').map((d) => d.text).filter((d) => SHARED.test(d));

/** After the bar's print and attributes (clef, key), before its first note. */
function putMarks(measure: string, marks: string[]): string {
  if (!marks.length) return measure;
  const own = new Set(sharedMarks(measure).map(kindOf));
  const add = marks.filter((m) => !own.has(kindOf(m))).map((m) => without(m, 'staff', 'offset'));
  if (!add.length || /\/>$/.test(measure)) return measure;
  const open = measure.match(/^<measure(?:\s[^>]*)?>/)![0].length;
  const note = measure.search(/<(?:note|backup|forward|harmony)[\s>]/);
  const head = measure.slice(open, note < 0 ? undefined : note);
  const ends = [...head.matchAll(/<\/(?:attributes|print)\s*>|<print(?:\s[^<>]*)?\/>/g)];
  const last = ends[ends.length - 1];
  const at = open + (last ? last.index! + last[0].length : 0);
  return measure.slice(0, at) + add.join('') + measure.slice(at);
}

/**
 * The score with only this part in it. Rehearsal letters, tempo, segno and
 * coda are often written over the top staff alone: the part gets them too,
 * or its player would not find "from letter B". Out of a score saved at concert
 * pitch it is written as its player reads it (written.ts). Null when there is no such part.
 */
export function partXml(xml: string, partId: string): string | null {
  // A space where a comment was: taking one out can't put another together.
  const src = xml.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ');
  const all = tagsOf(src, 'part');
  const isMine = new RegExp(`^<part${ID(partId)}`);
  const mine = all.find((p) => isMine.test(p.open));
  if (!mine) return null;
  const others = all.filter((p) => p !== mine).map((p) => tagsOf(p.inner, 'measure').map((m) => m.text));
  const own = tagsOf(mine.text, 'measure');
  const asRead = /<concert-score[\s/>]/.test(src) ? asPlayerReads(own.map((m) => m.text)) : own.map((m) => m.text);
  const body = putFor(mine.text, own, (_, bar) => {
    const measure = asRead[bar];
    const marks: string[] = [];
    for (const measures of others) {
      for (const m of measures[bar] ? sharedMarks(measures[bar]) : []) {
        if (!marks.some((x) => kindOf(x) === kindOf(m))) marks.push(m);
      }
    }
    return putMarks(measure, marks);
  });
  const isMineInList = new RegExp(`^<score-part${ID(partId)}`);
  const one = without(putFor(src, all, (_, i) => (i ? '' : body)), 'part-group', 'concert-score');
  return putFor(one, tagsOf(one, 'score-part'), (p) => (isMineInList.test(p.open) ? p.text : ''));
}

// ── Following ──

/** A score's own form (musicXmlForm). */
export interface ScoreForm {
  chart: SongChart;
  /** The measure of the file each bar of the form is, in order. */
  measures: number[];
  /** The chord chart the same file gives, when its bars are others: bars by section, and their measures. */
  charted?: { bars: number[]; measures: number[] };
}

/**
 * The score measure a chart cell is. The song's chart must have the form of
 * the score, section by section, or be the chart its file gives, or have as
 * many bars with no sections at all: null when it is another one (edited, or
 * from iReal Pro), and then the score does not pretend to follow.
 */
export function scoreBarIndex(chart: SongChart | null | undefined, form: ScoreForm): ((section: number, bar: number) => number | null) | null {
  if (!chart?.sections.length) return null;
  const bars = chart.sections.map((s) => s.bars.length);
  const shape = [{ bars: form.chart.sections.map((s) => s.bars.length), measures: form.measures }, ...(form.charted ? [form.charted] : [])].find((x) => `${x.bars}` === `${bars}`);
  const plain = bars.length === 1 && !chart.sections[0].label && bars[0] === form.measures.length;
  const measures = shape?.measures ?? (plain ? form.measures : null);
  if (!measures) return null;
  const starts = bars.map((_, i) => bars.slice(0, i).reduce((n, b) => n + b, 0));
  return (section, bar) => (bar >= 0 && bar < (bars[section] ?? 0) ? (measures[starts[section] + bar] ?? null) : null);
}

/** A song's digital score, as the app reads it (store.ts). */
export interface SongScore {
  songId: string;
  bandId: string;
  /** Where the file is in the bucket: `<band>/<song>/<name>`. */
  path: string;
  fileName: string | null;
  parts: ScorePart[];
  form: ScoreForm | null;
  /** The song when this file arrived (song_scores.anchor, 346). */
  anchor?: Anchor;
  /** Semitones the band plays it from the file, as measured (bandScore, stage.ts). */
  shift?: number;
  /** The key the notes are in, when it isn't the song's (move.ts); not kept. */
  notesIn?: string;
  /** The song's chords are another key's than the notes': the file's own are written over them; not kept. */
  ownChords?: boolean;
  source: 'file' | 'photo';
  updatedAt: string;
  /** Member → the part they play. */
  players: Record<string, string>;
}
