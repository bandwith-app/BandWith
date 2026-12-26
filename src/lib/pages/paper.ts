/**
 * The pages of a song's score on paper (336): which ones, in which order, and
 * where each part of the song starts on them, so they move with the music.
 *
 * The first file is songs.chart_url, the added ones are in song_pages; a song
 * nobody touched has no row, and its pages are its file's as they come.
 */
import type { SongChart } from '@/lib/ireal';
import { parseLyrics } from '@/lib/lyrics';
import { normalizeLyrics } from '@/lib/songFormat';

/** Left, top, width, height: fractions of the page. */
export type Box = [number, number, number, number];

export interface Page {
  id: string;
  /** An added file's path; none: the song's first file. */
  file?: string;
  /** Which page of that file, from 1. */
  n: number;
  /** Quarter turns to the right. */
  turn?: 1 | 2 | 3;
  /** A photo shown on whiter paper: the shadows go, the ink stays. The photo itself is never changed. */
  white?: true;
  /** Its size as shown (turned), any unit. */
  w: number;
  h: number;
  /** The printed part: the margins are left out. */
  box?: Box;
}

/** A part of the song starts here: the page, and how far down it (0 to 1). `s`: its name and which one of that name. */
export interface Start {
  s: string;
  p: string;
  y: number;
}

export interface PageFile {
  path: string;
  name: string;
}

export interface SongPaper {
  songId: string;
  bandId: string;
  chartRef: string;
  files: PageFile[];
  /** null: the first file as it is. */
  pages: Page[] | null;
  starts: Start[];
  updatedAt: string | null;
}

/** A song holds at most this many pages added by hand. */
export const MOST_PAGES = 40;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const asPage = (v: unknown): Page | null => {
  const p = v as Page | null;
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id || !num(p.n) || p.n < 1 || !num(p.w) || !num(p.h) || p.w <= 0 || p.h <= 0) return null;
  const b = p.box;
  const box = Array.isArray(b) && b.length === 4 && b.every(num) && b[2] > 0.02 && b[3] > 0.02 && b[0] >= 0 && b[1] >= 0 && b[0] + b[2] <= 1.001 && b[1] + b[3] <= 1.001 ? b : undefined;
  return {
    id: p.id,
    ...(typeof p.file === 'string' && p.file ? { file: p.file } : {}),
    n: Math.round(p.n),
    ...(p.turn === 1 || p.turn === 2 || p.turn === 3 ? { turn: p.turn } : {}),
    ...(p.white === true ? { white: true as const } : {}),
    w: p.w,
    h: p.h,
    ...(box ? { box } : {}),
  };
};

const asStart = (v: unknown): Start | null => {
  const s = v as Start | null;
  return s && typeof s === 'object' && typeof s.s === 'string' && typeof s.p === 'string' && num(s.y) && s.y >= 0 && s.y <= 1 ? { s: s.s, p: s.p, y: s.y } : null;
};

/** A row of song_pages. What can't be read is left out: the first file's own pages show then. */
export function paperFromRow(row: Record<string, unknown>): SongPaper {
  const list = (v: unknown) => (Array.isArray(v) ? v : []);
  const pages = list(row.pages).flatMap((p) => asPage(p) ?? []);
  return {
    songId: String(row.song_id),
    bandId: String(row.band_id),
    chartRef: String(row.chart_ref),
    files: list(row.files).flatMap((f) => (typeof (f as PageFile)?.path === 'string' ? { path: (f as PageFile).path, name: String((f as PageFile).name ?? '') } : [])),
    pages: pages.length ? pages : null,
    starts: list(row.starts).flatMap((s) => asStart(s) ?? []),
    updatedAt: (row.updated_at as string | null) ?? null,
  };
}

/** The pages of a file nobody ordered: "1", "2"… */
export const ownPages = (count: number, w: number, h: number): Page[] => Array.from({ length: count }, (_, i) => ({ id: String(i + 1), n: i + 1, w, h }));

export const newPageId = (): string => Math.random().toString(36).slice(2, 10);

/** A quarter turn to the right. A page of its own: what was written or shown on the old one doesn't fit it. */
export function turnedPage(p: Page): Page {
  const { box, turn, ...rest } = p;
  const next = (((turn ?? 0) + 1) % 4) as 0 | 1 | 2 | 3;
  return { ...rest, id: newPageId(), ...(next ? { turn: next } : {}), w: p.h, h: p.w, ...(box ? { box: [1 - box[1] - box[3], box[0], box[3], box[2]] as Box } : {}) };
}

// ── The parts of the song ──

/** The song's parts as it is written. `cells`: the names Follow gives to what is played in each ("section:bar", or "section:line"). */
export interface Run {
  /** null: a part with no name. */
  names: (string | null)[];
  cells: string[][];
  kind: 'bars' | 'lines';
}

const NO_RUN: Run = { names: [], cells: [], kind: 'lines' };

export function runOf(song: { chart?: SongChart | null; lyrics?: string | null }): Run {
  const sections = song.chart?.sections;
  if (sections?.length) return { kind: 'bars', names: sections.map((x) => x.label?.trim() || null), cells: sections.map((x, s) => x.bars.map((_, b) => `${s}:${b}`)) };
  const words = parseLyrics(normalizeLyrics(song.lyrics));
  if (!words.length) return NO_RUN;
  return { kind: 'lines', names: words.map((x) => x.name?.trim() || null), cells: words.map((x, s) => x.lines.flatMap((l, i) => (l.trim() ? `${s}:${i}` : []))) };
}

const plain = (n: string) => n.toLowerCase().trim().replace(/\s+/g, ' ');
/** "verse 2" → "verse" and 2; "chorus" has no number. */
const numbered = (n: string): [string, number | null] => {
  const m = /^(.*\D) ([1-9]\d?)$/.exec(n);
  return m ? [m[1], Number(m[2])] : [n, null];
};
const nameIn = (run: Run, s: number): [string, number | null] => {
  const n = run.names[s];
  // One with no name has no namesake: it is known by its place.
  return n ? numbered(plain(n)) : [`#${s + 1}`, null];
};
/**
 * "chorus|1": the second chorus. It holds when the song is edited around it, and "Verse 2" is the second verse
 * whether it is numbered or not: the app numbers them once there are two.
 */
export const keyOf = (run: Run, s: number): string => {
  const [name, n] = nameIn(run, s);
  if (n !== null) return `${name}|${n - 1}`;
  let before = 0;
  for (let i = 0; i < s; i++) if (nameIn(run, i)[0] === name) before++;
  return `${name}|${before}`;
};

/**
 * Where a part is read. One with no place of its own is read where the nearest of the same name is: paper writes a
 * chorus once. Not a numbered one: a second verse has other words.
 */
export function startOf(run: Run, starts: readonly Start[], s: number): Start | null {
  const key = keyOf(run, s);
  const own = starts.find((x) => x.s === key);
  if (own || nameIn(run, s)[1] !== null) return own ?? null;
  const cut = key.lastIndexOf('|') + 1;
  const name = key.slice(0, cut);
  const n = Number(key.slice(cut));
  const far = (x: Start) => Math.abs(Number(x.s.slice(cut)) - n);
  return starts.filter((x) => x.s.lastIndexOf('|') + 1 === cut && x.s.startsWith(name)).sort((a, b) => far(a) - far(b))[0] ?? null;
}

/** The parts nobody showed yet, those read at a namesake's place left out. */
export const missing = (run: Run, starts: readonly Start[]): number[] => run.names.flatMap((_, s) => (startOf(run, starts, s) ? [] : [s]));

export const startsOn = (pages: readonly Page[], starts: readonly Start[]): Start[] => starts.filter((x) => pages.some((p) => p.id === x.p));

/** Every part has its place: the pages move with the song. */
export const follows = (run: Run, paper: { pages: readonly Page[]; starts: readonly Start[] }): boolean =>
  run.names.length > 0 && missing(run, startsOn(paper.pages, paper.starts)).length === 0;

/** Parts of one name are told apart by their number: [name, 2]; one alone, or numbered already, has none. */
export function partName(run: Run, s: number): { name: string | null; n: number | null } {
  const name = run.names[s];
  if (!name) return { name: null, n: s + 1 };
  const same = run.names.flatMap((x, i) => (x && plain(x) === plain(name) ? [i] : []));
  return { name, n: same.length > 1 && nameIn(run, s)[1] === null ? same.indexOf(s) + 1 : null };
}

// ── The part of the paper a part of the song takes ──

/** On page `p` (its place in the list), from and to: fractions of the whole page. */
export interface Strip {
  p: number;
  from: number;
  to: number;
}

const top = (p: Page) => p.box?.[1] ?? 0;
const end = (p: Page) => (p.box ? p.box[1] + p.box[3] : 1);

const BLANK = 0.03;

/** From where it starts to where the next thing written starts. Empty: nobody showed where it is. */
export function stripsOf(pages: readonly Page[], starts: readonly Start[], run: Run, s: number): Strip[] {
  const st = startOf(run, startsOn(pages, starts), s);
  if (!st) return [];
  const p0 = pages.findIndex((p) => p.id === st.p);
  const next = starts
    .map((x) => ({ p: pages.findIndex((q) => q.id === x.p), y: x.y }))
    .filter((x) => x.p > p0 || (x.p === p0 && x.y > st.y + 0.005))
    .sort((a, b) => a.p - b.p || a.y - b.y)[0];
  // The last part written ends with its page: what follows may be another song.
  const till = next ?? { p: p0, y: Math.min(1, Math.max(end(pages[p0]), st.y + 0.05)) };
  const out: Strip[] = [];
  for (let p = p0; p <= till.p; p++) {
    const from = p === p0 ? st.y : top(pages[p]);
    const to = p === till.p ? till.y : end(pages[p]);
    // The blank above the first thing on a page is not the end of the part before it.
    if (to - from > (p === p0 ? 0.004 : BLANK)) out.push({ p, from, to });
  }
  return out;
}

/** A strip's height, for a page one wide as it is shown (its margins left out). */
const tall = (pages: readonly Page[], x: Strip) => {
  const p = pages[x.p];
  return ((x.to - x.from) * p.h) / (p.w * (p.box?.[2] ?? 1));
};
export const heightOf = (pages: readonly Page[], strips: readonly Strip[]): number => strips.reduce((n, x) => n + tall(pages, x), 0);

/** The point `f` (0 to 1) of the way through them. */
export function pointIn(pages: readonly Page[], strips: readonly Strip[], f: number): { p: number; y: number } | null {
  if (!strips.length) return null;
  let left = Math.max(0, Math.min(1, f)) * heightOf(pages, strips);
  for (const x of strips) {
    const size = tall(pages, x);
    if (left <= size || x === strips[strips.length - 1]) return { p: x.p, y: x.from + (x.to - x.from) * Math.min(1, size ? left / size : 0) };
    left -= size;
  }
  return null;
}
