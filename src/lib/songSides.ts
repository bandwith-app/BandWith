/**
 * "Yours" and "theirs" of one field of a song: each box says what differs from the other. Where the few words of a
 * chart, a track or a file read alike, the bars, lines and facts that are not the same; where a long text differs
 * below what the box shows, from there. `same`: it still can't be said (src/lib/notShown.ts says so).
 */
import type { ChartBar, SongChart } from './ireal';
import { asLineTiming } from './lineTiming';
import type { Meter } from './meter';
import { clockText, timeOf } from './songClock';
import { formatDuration } from './songFields';
import type { DraftConflict, DraftField, FileSlot, SongDraft } from './songDraft';
import { temposOf, ticksPerBeat, type TrackPlan } from './track/plan';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** What a file's box knows besides its name. */
type Slot = FileSlot & { seconds?: number | null };

export interface SideContext {
  t: T;
  /** The draft's time signature: what bars and beats are counted in. */
  meter: Meter;
  /** The song as stored now: what a time set in the app is read from. */
  song: unknown;
  /** Who saved it and when, as words; '' unknown. */
  by: string;
  ago: string;
}

/** A long line, from a little before where it parts from the other. */
function close(line: string, other: string): string {
  let i = 0;
  while (i < line.length && line[i] === other[i]) i++;
  return i > 80 ? `…${line.slice(i - 30)}` : line;
}

/** Each text from the line before the first one that differs, so the box shows it. */
function fromTheDifference(a: string, b: string): [string, string] {
  const [x, y] = [a.split('\n'), b.split('\n')];
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  const cut = (lines: string[], other: string[]) => {
    const at = Math.min(i, lines.length - 1);
    const from = lines.map((l, n) => (n === i ? close(l, other[i] ?? '') : l));
    return i < 2 ? from.join('\n') : ['…', ...from.slice(Math.min(i - 1, at))].join('\n');
  };
  return [cut(x, y), cut(y, x)];
}

/** As it can be read: spaces at the end of a line are not seen. */
const read = (s: string) => s.replace(/[ \t]+$/gm, '').trim();

/** One thing said of a value, under a key the other side's has too. */
type Facts = Map<string, string>;

/** Only what is not the same, at most `most` of a kind ("bar:…", "line:…"); `gone` says what one side lacks. */
function apart(a: Facts, b: Facts, gone: (key: string) => string, most = 6): [string, string] {
  const count: Record<string, number> = {};
  const keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => {
    if (a.get(k) === b.get(k)) return false;
    const kind = k.split(':')[0];
    count[kind] = (count[kind] ?? 0) + 1;
    return count[kind] <= most;
  });
  const side = (f: Facts) => keys.map((k) => f.get(k) ?? gone(k)).join('\n');
  return [side(a), side(b)];
}

const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`;
const rounded = (n: number) => Math.round(n * 10) / 10;

/** "Bar 3, beat 1". */
function place(ticks: number, meter: Meter, t: T): string {
  const bar = Math.floor(ticks / meter.num);
  const beat = Math.floor((ticks - bar * meter.num) / ticksPerBeat(meter)) + 1;
  return t('Bar {n}, beat {beat}', { n: bar + 1, beat });
}
const lineFact = (i: number, where: string, t: T) => t('Line {n}: {place}', { n: i + 1, place: where });
/** A line one side has no place for reads "—". */
const goneLine = (t: T) => (key: string) => (key.startsWith('line:') ? lineFact(Number(key.slice(5)), '—', t) : '—');

function planFacts(p: TrackPlan, meter: Meter, t: T): Facts {
  const tempos = temposOf(p, meter);
  const lines = p.sections.flatMap((s) => s.lines.map((l) => ({ ...l, section: s.name })));
  const confirmed = [p.ok.grid && t('Tempo'), p.ok.sections && t('Song parts'), p.ok.lyrics && t('Lyrics')].filter(Boolean).join(', ');
  return new Map([
    ['tempo', [`${rounded(p.bpm)} BPM`, ...tempos.slice(1).map((x) => `${t('Tempo change at bar {n}', { n: x.bar + 1 })}: ${rounded(x.bpm)} BPM`)].join('\n')],
    ['key', t('Key: {key}', { key: p.key || t('None') })],
    ['bar1', `${t('Bar 1')}: ${seconds(p.bar1)}`],
    ['parts', p.sections.map((s) => `${s.name} ${s.bars}`).join(' · ')],
    ['volume', `${t('Track')} ${Math.round((p.track ?? 1) * 100)}% · ${t('Click')} ${Math.round((p.click ?? 1) * 100)}%`],
    ['confirmed', t('Confirmed: {list}', { list: confirmed || t('None') })],
    ['placed', t('Lines placed: {n}', { n: lines.length })],
    ['tapped', t('Tapped: {n}', { n: p.tapped?.length ?? 0 })],
    ['skip', t('Lines left out: {n}', { n: p.skip?.length ?? 0 })],
    ...lines.map((l): [string, string] => [`line:${l.i}`, lineFact(l.i, `${l.section}, ${place(l.t, meter, t)}`, t)]),
  ]);
}

function barWords(b: ChartBar, t: T): string {
  const times = Object.entries(b.times ?? {}).map(([n, w]) => `${n}×: ${w}`);
  const endings = b.endings?.length ? b.endings.join(', ') : b.ending;
  return [
    b.chords.join(' '),
    b.time,
    b.repeatStart && t('Repeat start'),
    b.repeatEnd && t('Repeat end'),
    endings && t('Ending {n}', { n: endings }),
    b.segno && t('Segno'),
    b.coda && t('Coda'),
    b.doubleEnd && t('Double bar line'),
    b.final && t('Final bar line'),
    b.end && t('End'),
    b.text,
    b.cue,
    ...times,
    b.rhythm,
    b.phrase && t('Phrase'),
  ]
    .filter(Boolean)
    .join(' · ');
}

function chartFacts(c: SongChart, summary: string, t: T): Facts {
  let n = 0;
  return new Map([
    ['summary', summary],
    ['head', [c.title, c.composer].filter(Boolean).join(' · ')],
    ...c.sections.flatMap((s, i): [string, string][] => [
      [`part:${i}`, [s.label, s.cue, ...Object.entries(s.times ?? {}).map(([k, w]) => `${k}×: ${w}`)].filter(Boolean).join(' · ')],
      ...s.bars.map((b): [string, string] => [`bar:${++n}`, `${t('Bar {n}', { n })}: ${barWords(b, t)}`]),
    ]),
  ]);
}

/** The parts a file plays, in order; with their places in the song, told apart where the names are alike. */
const order = (entries: { at: number; label: string | null }[], places: boolean) => entries.map((e) => [e.label, places || !e.label ? e.at + 1 : ''].filter(Boolean).join(' ')).join(' · ');

/** Times and parts set in the editor: theirs are what the song has. */
function timesSides(k: DraftField, mine: unknown, a: string, b: string, { t, meter, song }: SideContext): [string, string] {
  const stored = (song ?? {}) as { tempo_map?: unknown; first_downbeat_ms?: number | null; audio_url?: string | null; line_timing?: unknown; track_arrangement?: { order?: { at: number; label: string | null }[] } | null };
  if (k === 'clock') return [a, clockText(timeOf(stored, stored.audio_url), t)];
  if (k === 'parts') {
    const [x, y] = [(mine as SongDraft['parts'])?.order ?? [], stored.track_arrangement?.order ?? []];
    const places = order(x, false) === order(y, false);
    const said = (e: typeof y, shown: string) => [shown, order(e, places) || t('None')].join('\n');
    return [said(x, a), said(y, b)];
  }
  const theirs = asLineTiming(stored.line_timing);
  const ticks = k === 'lines' ? ((mine as SongDraft['lines'])?.timing?.at ?? []) : null;
  const count = ticks ? ticks.length : ((mine as SongDraft['lineTimes'])?.ms.length ?? 0);
  const facts = (at: number[] | null, n: number): Facts =>
    new Map([['placed', t('Lines placed: {n}', { n })], ...(at ?? []).map((x, i): [string, string] => [`line:${i}`, lineFact(i, place(x, meter, t), t)])]);
  const [x, y] = [facts(ticks, count), facts(ticks && (theirs?.at ?? []), theirs?.at.length ?? 0)];
  if (!ticks) return [`${a}\n${x.get('placed')}`, `${b}\n${y.get('placed')}`];
  const [p, q] = apart(x, y, goneLine(t), 3);
  return [[a, p || x.get('placed')].join('\n'), [b, q || y.get('placed')].join('\n')];
}

function fileSides(k: DraftField, mine: Slot, theirs: Slot, name: string, { song, by, ago }: SideContext): [string, string] {
  const long = (s: number | null | undefined) => (s ? formatDuration(s) : '');
  const size = mine.file ? `${(mine.file.size / 1_000_000).toFixed(1)} MB` : '';
  const theirLength = theirs.seconds ?? (k === 'audio' ? (song as { duration_seconds?: number | null } | null)?.duration_seconds : null);
  return [[name, size, long(mine.seconds)].filter(Boolean).join(' · '), [name, long(theirLength), by, ago].filter(Boolean).join(' · ')];
}

/** `shownMine` and `shownTheirs`: the field as the sheet would show it. */
export function songSides(k: DraftField, mine: unknown, theirs: unknown, shownMine: string, shownTheirs: string, ctx: SideContext): { mine: string; theirs: string; same: boolean } {
  const { t, meter } = ctx;
  let [a, b] = [shownMine, shownTheirs];
  if (k === 'lyrics' || k === 'bandNotes') [a, b] = fromTheDifference(a, b);
  else if ((k === 'clock' || k === 'lines' || k === 'parts' || k === 'lineTimes') && !theirs) [a, b] = timesSides(k, mine, a, b, ctx);
  else if (k === 'plan') {
    const facts = (p: unknown) => (p ? planFacts(p as TrackPlan, meter, t) : new Map([['tempo', t('None')]]));
    const [x, y] = apart(facts(mine), facts(theirs), goneLine(t), 3);
    [a, b] = x === y ? [t('Track'), t('Track')] : [x, y];
  } else if (k === 'chart' && mine && theirs) {
    const [x, y] = apart(chartFacts(mine as SongChart, a, t), chartFacts(theirs as SongChart, b, t), (key) => (key.startsWith('bar:') ? `${t('Bar {n}', { n: Number(key.slice(4)) })}: —` : '—'));
    if (read(x) !== read(y)) [a, b] = [x, y];
  } else if ((k === 'audio' || k === 'track' || k === 'score') && a === b && mine && theirs) [a, b] = fileSides(k, mine as Slot, theirs as Slot, a, ctx);
  return { mine: a, theirs: b, same: read(a) === read(b) };
}

/**
 * The save's question after its uploads were taken back: a file picked here is shown as the picked one (its name,
 * size and length), not as the upload that is gone.
 */
export function withPicked(conflicts: DraftConflict[], uploaded: string[], draft: Pick<SongDraft, 'audio' | 'track' | 'score' | 'durationSeconds'>): DraftConflict[] {
  return conflicts.map((c) => {
    if (c.field !== 'audio' && c.field !== 'track' && c.field !== 'score') return c;
    const ref = (c.mine as FileSlot | null)?.ref;
    if (!ref || !uploaded.includes(ref)) return c;
    return { ...c, mine: { ...draft[c.field], ...(c.field === 'audio' ? { seconds: draft.durationSeconds } : {}) } };
  });
}
