/**
 * The shape of a song, from what the band wrote: the sections of its chart
 * (as long as their bars) or, with no chart, the headings of its lyrics (as
 * long as their lines). Nothing is guessed: a song with no named sections has
 * no shape, one with no length has no place on a time line.
 */
import { asSongChart } from '@/lib/ireal';
import { parseLyrics } from '@/lib/lyrics';

/** How a section stands: a chorus is tall, what is played without words is low, the rest in between. */
export type SectionLevel = 'low' | 'mid' | 'high';
export interface ShapeSection {
  name: string;
  level: SectionLevel;
  /** Bars, or lines. */
  size: number;
}
export type SongShape = ShapeSection[];

const HIGH = /^(chorus|refrain|hook|ritornello|rit\.?|coro|estribillo|refr[aã]o|refrão|refrain)\b/i;
const LOW = /^(intro|outro|interlude|instrumental|break|solo|coda|tag|vamp|turnaround|introduzione|interludio|strumentale|finale|assolo|zwischenspiel|interl[uú]dio|puente instrumental)\b/i;

/** "Chorus 2", "Final chorus", "Ritornello": from the name the band gave it. */
export const levelOf = (name: string): SectionLevel => {
  const n = name.trim();
  if (HIGH.test(n) || /^(last|final|ultimo|último|letzter|dernier)\s+(chorus|refrain|coro|ritornello|estribillo|refr[aã]o)/i.test(n)) return 'high';
  return LOW.test(n) ? 'low' : 'mid';
};

export function songShape(song: { lyrics?: string | null; chord_chart?: unknown; chart?: unknown } | null | undefined): SongShape | null {
  if (!song) return null;
  const chart = asSongChart(song.chord_chart ?? song.chart);
  const from = chart
    ? chart.sections.map((s) => ({ name: s.label ?? '', size: s.bars.reduce((n, b) => n + (b.span ?? 1), 0) }))
    : parseLyrics(song.lyrics).map((s) => ({ name: s.name ?? '', size: s.lines.filter((l) => l.trim()).length }));
  const named = from.filter((s) => s.size > 0);
  // One section, or none with a name: that is a text, not a shape.
  if (named.length < 2 || !named.some((s) => s.name.trim())) return null;
  return named.map((s) => ({ ...s, level: levelOf(s.name) }));
}

/** Enough lengths to draw a time line: all of them, or all but one in five. Else the songs are counted, not drawn. */
export const canDraw = (songs: { seconds: number }[]): boolean => {
  const missing = songs.filter((s) => !(s.seconds > 0)).length;
  return songs.length > 0 && missing * 5 <= songs.length && missing < songs.length;
};

export interface DrawnSong {
  /** First column and how many. */
  at: number;
  cols: number;
  /** The height of each column; null: the empty one between two sections. */
  levels: (SectionLevel | null)[];
  /** No length known: one column of small dots, no width is claimed. */
  unknown: boolean;
  shaped: boolean;
}

/** Shares `cols` columns between sizes, in order, each at least one. */
export function share(sizes: number[], cols: number): number[] {
  const total = sizes.reduce((a, b) => a + b, 0);
  if (!sizes.length || total <= 0) return sizes.map(() => 0);
  let sum = 0;
  let used = 0;
  return sizes.map((s, i) => {
    sum += s;
    const left = sizes.length - 1 - i;
    const end = Math.min(cols - left, Math.max(used + 1, Math.round((sum / total) * cols)));
    const n = Math.max(1, end - used);
    used += n;
    return n;
  });
}

const spread = (shape: SongShape | null, cols: number, parts: boolean): (SectionLevel | null)[] => {
  if (!shape || cols < 3) return Array.from({ length: cols }, () => 'mid' as const);
  // More sections than columns: the ones that fit, by where each column falls.
  if (shape.length > cols) {
    const total = shape.reduce((n, s) => n + s.size, 0);
    return Array.from({ length: cols }, (_, c) => {
      let at = ((c + 0.5) / cols) * total;
      for (const s of shape) if ((at -= s.size) <= 0) return s.level;
      return shape[shape.length - 1].level;
    });
  }
  return share(shape.map((s) => s.size), cols).flatMap((n, i) => Array.from({ length: n }, (_, c) => (parts && n > 2 && c === n - 1 && i < shape.length - 1 ? null : shape[i].level)));
};

/**
 * Songs on one line of `cols` dots, one or two empty dots between them (none when they are too many). `seconds` is
 * what the whole line is worth, so two sets are drawn on the same scale.
 */
export function drawSet(songs: { seconds: number; shape: SongShape | null }[], seconds: number, cols: number, parts = false): DrawnSong[] {
  if (!songs.length) return [];
  const sizes = songs.map((s) => Math.max(0, s.seconds));
  const total = sizes.reduce((a, b) => a + b, 0);
  const width = Math.max(songs.length, Math.min(cols, Math.round((total / Math.max(seconds, total)) * cols)));
  const gap = width >= songs.length * 7 ? 2 : width >= songs.length * 3 ? 1 : 0;
  const each = share(sizes, width - gap * (songs.length - 1));
  let at = 0;
  return songs.map((s, i) => {
    const drawn: DrawnSong = { at, cols: each[i], levels: spread(s.seconds > 0 ? s.shape : null, each[i], parts), unknown: !(s.seconds > 0), shaped: !!s.shape && s.seconds > 0 };
    at += each[i] + gap;
    return drawn;
  });
}
