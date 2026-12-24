/**
 * Pages of a photographed score → one score. The meter, key and clef of a
 * page that doesn't print them again come from the page before; from here on
 * every bar knows the ones it is in, and a change is simply a bar with another
 * one than the bar before.
 */
import type { BarReading, PageReading, SystemBox } from './format';
import { barTicks, parseVoice, voiceTicks } from './notes';
import { matchLines } from './partNames';

/** What holds from a bar on, until the next change. */
export interface Context {
  time: string;
  key: number;
  clef: string;
}
/** `marks` holds the other signs only: meter, key and clef are the bar's own. */
export interface Bar extends BarReading, Context {}

export interface Part {
  name: string;
  bars: Bar[];
}

/** Where a bar is in the pictures, as shares of the page (0–1). */
export interface BarPlace {
  page: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** false: only the line of music is known, not where the bar is in it. */
  exact: boolean;
}

export interface Score {
  title: string | null;
  parts: Part[];
  places: (BarPlace | null)[];
  /** The page each bar is on. */
  pages: number[];
}

export interface PageSize {
  width: number;
  height: number;
}

export const emptyBar = (): BarReading => ({ notes: ['R'], voice2: [], chords: [], lyrics: [], marks: [], sure: true });

export const markValue = (bar: Pick<BarReading, 'marks'>, name: string): string | null => {
  const m = bar.marks.find((x) => x.startsWith(`${name}:`));
  return m ? m.slice(name.length + 1) : null;
};
export const hasMark = (bar: Pick<BarReading, 'marks'>, name: string) => bar.marks.includes(name);

/** Signs that hold for the whole band, whatever staff they are printed over. */
const EVERYONES = /^(?:repeat-|ending:|segno|coda|to-coda|fine|dc|ds|double|final|tempo:|rehearsal:)/;
export const isEveryones = (mark: string) => EVERYONES.test(mark);
export const markName = (mark: string) => mark.split(':')[0];

/** Nothing sounds in this bar. */
export const isSilent = (b: BarReading) => [b.notes, b.voice2].every((v) => parseVoice(v).every((n) => !n.pitches.length));

/** The ticks of the pick-up bar, or 0 when the score starts with a full one. */
export function pickupTicks(parts: readonly Part[]): number {
  if (!parts.length || (parts[0].bars.length ?? 0) < 2) return 0;
  const full = barTicks(parts[0].bars[0].time);
  // A staff that rests through it may say "a whole bar of rest".
  const own = parts.map((p) => p.bars[0]).filter((b) => b.notes.length && !b.notes.includes('R')).map((b) => voiceTicks(parseVoice(b.notes), full));
  const longest = Math.max(0, ...own);
  return longest < full ? longest : 0;
}
/** The number printed for a bar: a pick-up isn't counted (0). */
export const barNumber = (score: Pick<Score, 'parts'>, bar: number) => (pickupTicks(score.parts) ? bar : bar + 1);

/** Bars of a page → their places in the picture, from the lines of music the reading saw. */
export function barPlaces(page: number, systems: readonly SystemBox[], bars: number, size: PageSize): (BarPlace | null)[] {
  const out: (BarPlace | null)[] = [];
  const counted = systems.reduce((n, s) => n + s.barlines.length, 0);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  for (const s of systems) {
    const xs = [...s.barlines].sort((a, b) => a - b);
    let from = s.left;
    for (const x of xs) {
      out.push({
        page,
        top: clamp(s.top / size.height),
        bottom: clamp(s.bottom / size.height),
        left: clamp(from / size.width),
        right: clamp(x / size.width),
        exact: counted === bars && x > from,
      });
      from = x;
    }
  }
  if (out.length === bars) return out;
  // The lines of music hold another number of bars than was read: only the
  // neighborhood is known. Bars are spread over the lines, none is "exact".
  if (!systems.length) return Array.from({ length: bars }, () => null);
  return Array.from({ length: bars }, (_, i) => {
    const s = systems[Math.min(systems.length - 1, Math.floor((i * systems.length) / bars))];
    return { page, top: clamp(s.top / size.height), bottom: clamp(s.bottom / size.height), left: 0, right: 1, exact: false };
  });
}

export interface Joined {
  score: Score;
  /** Staves whose part is a guess, by the first bar of their page. */
  guessed: { part: number; bar: number; name: string }[];
}

/** One reading per page, in order → the score. Pages without music are skipped. */
export function join(pages: readonly PageReading[], sizes: readonly PageSize[] = []): Joined {
  const parts: Part[] = [];
  const places: (BarPlace | null)[] = [];
  const pageOf: number[] = [];
  const guessed: Joined['guessed'] = [];
  // What is in force at the end of the page before: the meter and the tempo for everybody, key and clef per part.
  const state: { key: number; clef: string }[] = [];
  let time = '4/4';
  let tempo: string | null = null;
  let title: string | null = null;

  pages.forEach((page, pageIndex) => {
    if (!page.isMusic || !page.parts.length) return;
    title ??= page.title;
    const count = Math.max(...page.parts.map((p) => p.bars.length));
    const before = places.length;
    const known = parts.length;
    const lines = known ? matchLines(page.parts.map((p) => p.name), parts.map((p) => p.name)) : page.parts.map(() => ({ part: -1, sure: true }));
    const target = lines.map(({ part, sure }, i) => {
      const p = page.parts[i];
      let at = part;
      if (at < 0) {
        at = parts.length;
        // A staff that starts later has rested until here.
        const silent = Array.from({ length: before }, (_, k): Bar => ({ ...emptyBar(), time: parts[0].bars[k].time, key: p.key, clef: p.clef }));
        parts.push({ name: p.name, bars: silent });
        state.push({ key: p.key, clef: p.clef });
      }
      if (!sure) guessed.push({ part: at, bar: before, name: p.name });
      return at;
    });
    const sources = parts.map((_, k) => page.parts[target.indexOf(k)] as PageReading['parts'][number] | undefined);

    time = page.parts.find((p) => p.time)?.time ?? time;
    const pageTempo = page.parts.find((p) => p.tempo)?.tempo ?? null;
    sources.forEach((source, k) => {
      if (!source) return;
      state[k] = { key: source.key, clef: source.clef };
      parts[k].name ||= source.name;
    });
    for (let b = 0; b < count; b++) {
      const read = sources.map((s) => s?.bars[b]);
      // A meter, a tempo or a repeat printed on one staff only still holds for all of them.
      const said = (name: string) => read.map((bar) => bar && markValue(bar, name)).filter((v): v is string => !!v);
      time = said('time').find((v) => v !== time) ?? time;
      const everyones = new Map<string, string>();
      for (const bar of read) for (const m of bar?.marks ?? []) if (isEveryones(m) && !everyones.has(markName(m))) everyones.set(markName(m), m);
      if (b === 0 && pageTempo && !everyones.has('tempo')) everyones.set('tempo', `tempo:${pageTempo}`);
      // Said again where nothing changes, it is no change.
      if (everyones.get('tempo') === `tempo:${tempo}`) everyones.delete('tempo');
      tempo = everyones.get('tempo')?.slice('tempo:'.length) ?? tempo;

      parts.forEach((part, k) => {
        const bar = read[k];
        const now = state[k];
        const key = bar && markValue(bar, 'key');
        const clef = bar && markValue(bar, 'clef');
        if (key) now.key = Number(key);
        if (clef) now.clef = clef;
        const own = (bar?.marks ?? []).filter((m) => !isEveryones(m) && !/^(?:time|key|clef):/.test(m));
        // A staff with fewer bars than the others: the missing ones need a look.
        const missing = !!sources[k] && !bar;
        part.bars.push({ ...(bar ?? { ...emptyBar(), sure: !missing }), marks: [...everyones.values(), ...own], time, ...now });
      });
      pageOf.push(pageIndex);
    }
    places.push(...barPlaces(pageIndex, page.systems, count, sizes[pageIndex] ?? { width: 1, height: 1 }));
  });
  return { score: { title, parts, places, pages: pageOf }, guessed };
}

export const joinPages = (pages: readonly PageReading[], sizes: readonly PageSize[] = []): Score => join(pages, sizes).score;
