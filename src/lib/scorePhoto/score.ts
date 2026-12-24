/**
 * Pages of a photographed score → one score. The meter, key, clef and tempo
 * of a page that doesn't print them again come from the page before; from
 * here on every bar knows the ones it is in.
 */
import type { BarReading, PageReading, SystemBox } from './format';
import { barTicks } from './notes';

export interface Bar extends BarReading {
  time: string;
  key: number;
  clef: string;
}

export interface Part {
  name: string;
  tempo: number | null;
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

const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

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

/** One reading per page, in order → the score. Pages without music are skipped. */
export function joinPages(pages: readonly PageReading[], sizes: readonly PageSize[] = []): Score {
  const parts: Part[] = [];
  const places: (BarPlace | null)[] = [];
  // What is in force at the end of the page before, per part.
  const state: { time: string; key: number; clef: string }[] = [];
  let title: string | null = null;

  pages.forEach((page, pageIndex) => {
    if (!page.isMusic || !page.parts.length) return;
    title ??= page.title;
    const count = Math.max(...page.parts.map((p) => p.bars.length));
    const before = places.length;
    const taken = new Set<number>();
    const target = page.parts.map((p, i) => {
      // By name first (a page may leave out a resting staff), then by place.
      const byName = p.name ? parts.findIndex((q, k) => !taken.has(k) && fold(q.name) === fold(p.name) && fold(p.name) !== '') : -1;
      const at = byName >= 0 ? byName : page.parts.length === parts.length && !taken.has(i) ? i : parts.findIndex((q, k) => !taken.has(k) && !p.name && k === i);
      if (at >= 0) {
        taken.add(at);
        return at;
      }
      parts.push({ name: p.name, tempo: p.tempo, bars: [] });
      state.push({ time: p.time ?? '4/4', key: p.key, clef: p.clef });
      taken.add(parts.length - 1);
      // A staff that starts later has rested until here.
      const added = parts[parts.length - 1];
      for (let k = 0; k < before; k++) {
        const like = parts[0] !== added ? parts[0].bars[k] : undefined;
        added.bars.push({ ...emptyBar(), time: like?.time ?? '4/4', key: p.key, clef: p.clef });
      }
      return parts.length - 1;
    });

    parts.forEach((part, k) => {
      const source = page.parts[target.indexOf(k)] as PageReading['parts'][number] | undefined;
      const now = state[k];
      if (source) {
        now.key = source.key;
        now.clef = source.clef;
        if (source.time) now.time = source.time;
        if (!part.name) part.name = source.name;
        part.tempo ??= source.tempo;
      }
      for (let b = 0; b < count; b++) {
        const bar = source?.bars[b];
        const was = { ...now };
        const time = bar && markValue(bar, 'time');
        const key = bar && markValue(bar, 'key');
        const clef = bar && markValue(bar, 'clef');
        if (time) now.time = time;
        if (key !== null && key !== undefined) now.key = Number(key);
        if (clef) now.clef = clef;
        // A staff with fewer bars than the others: the missing ones need a look.
        const missing = !!source && !bar;
        // The key, meter and clef at the start of a page, said once more on its
        // first bar, or repeated where nothing changes, are no change.
        const same = (m: string) => m === `time:${was.time}` || m === `key:${was.key}` || m === `clef:${was.clef}`;
        const read = bar ? { ...bar, marks: bar.marks.filter((m) => !same(m)) } : { ...emptyBar(), sure: !missing };
        part.bars.push({ ...read, ...now });
      }
    });
    places.push(...barPlaces(pageIndex, page.systems, count, sizes[pageIndex] ?? { width: 1, height: 1 }));
  });
  // A meter printed on one staff only still holds for all of them.
  for (let b = 0; b < places.length; b++) {
    const printed = parts.map((p) => markValue(p.bars[b], 'time')).find(Boolean);
    if (!printed) continue;
    for (const p of parts) {
      if (p.bars[b].time === printed) continue;
      for (let k = b; k < p.bars.length && (k === b || !markValue(p.bars[k], 'time')); k++) p.bars[k] = { ...p.bars[k], time: printed };
    }
  }
  return { title, parts, places };
}

export const barLength = (bar: Pick<Bar, 'time'>) => barTicks(bar.time);
