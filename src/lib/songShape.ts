/**
 * The parts of a song, from what the band wrote: the sections of its chart
 * (as long as their bars) or, with no chart, the headings of its lyrics (as
 * long as their lines). Nothing is guessed: a song with no named sections has
 * no parts, one with no length has no place on a line.
 */
import { asSongChart } from '@/lib/ireal';
import { parseLyrics } from '@/lib/lyrics';

export interface ShapeSection {
  name: string;
  /** Bars, or lines. */
  size: number;
}
export type SongShape = ShapeSection[];

export function songShape(song: { lyrics?: string | null; chord_chart?: unknown; chart?: unknown } | null | undefined): SongShape | null {
  if (!song) return null;
  const chart = asSongChart(song.chord_chart ?? song.chart);
  const from = chart
    ? chart.sections.map((s) => ({ name: s.label ?? '', size: s.bars.reduce((n, b) => n + (b.span ?? 1), 0) }))
    : parseLyrics(song.lyrics).map((s) => ({ name: s.name ?? '', size: s.lines.filter((l) => l.trim()).length }));
  const named = from.filter((s) => s.size > 0);
  // One section, or none with a name: that is a text, not parts.
  if (named.length < 2 || !named.some((s) => s.name.trim())) return null;
  return named;
}

/** Enough lengths to draw a time line: all of them, or all but one in five. Else the songs are counted, not drawn. */
export const canDraw = (songs: { seconds: number }[]): boolean => {
  const missing = songs.filter((s) => !(s.seconds > 0)).length;
  return songs.length > 0 && missing * 5 <= songs.length && missing < songs.length;
};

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

/**
 * Pieces on one line of `cols` dots, empty dots between them. `total` is what
 * the whole line is worth, so two sets are drawn on the same scale. A piece
 * with no size (no length saved) gets one column: no width is claimed.
 */
export function layLine(sizes: number[], total: number, cols: number): { at: number; cols: number }[] {
  if (!sizes.length) return [];
  const own = sizes.reduce((a, b) => a + Math.max(0, b), 0);
  const width = Math.max(sizes.length, Math.min(cols, Math.round((own / Math.max(total, own)) * cols)));
  const gap = width >= sizes.length * 3 ? 1 : 0;
  const each = share(sizes.map((s) => Math.max(0, s)), width - gap * (sizes.length - 1));
  let at = 0;
  return each.map((n) => {
    const piece = { at, cols: n };
    at += n + gap;
    return piece;
  });
}
