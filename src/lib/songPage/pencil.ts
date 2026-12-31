import { onNotes, onWords, RANGE, show, type Held, type Mark, type Place } from './anchors';
import { heldBy, keep, laid, spotFrom, spotIn, type Room } from './freehand';
import { rehook, type Hook } from './hooks';
import { shapesOf, type NoteSpot, type Rect, type Shape } from './noteShapes';

/**
 * What a musician writes on a song for themselves, on the page as it is drawn now: where each mark goes,
 * which one is under a finger, and what a tool does. Pure: the page is measured by who draws it.
 */
export type Kind = 'marker' | 'breath' | 'stop' | 'circle' | 'hold' | 'louder' | 'softer' | 'text' | 'draw';
/** `w`, `l`, `o`: the word it is on, its line's number and the lines that read alike, so it is found again when the words are corrected (hooks.ts). */
export interface PencilMark extends Mark { id?: string; /** One of the band's (365): said by where it is kept, never stored in the mark. */ band?: true; /** Never stored either: the band's only on this device, the account didn't take it. */ unsent?: true; w?: string; l?: number; o?: string[] }

/**
 * Whose a mark is, as every page that draws marks shows it (words, chords, scores, Live, pages): the band's, the
 * band's that didn't get there, mine. Told apart by the line under the mark too, never by color alone.
 */
export type Whose = 'band' | 'unsent' | 'mine';
export const WHOSE: readonly Whose[] = ['band', 'unsent', 'mine'];
export const whoseOf = (m: { band?: true; unsent?: true }): Whose => (m.unsent ? 'unsent' : m.band ? 'band' : 'mine');
export const INK_OF: Record<Whose, string> = { band: 'var(--accent-rehearsal-ink)', unsent: 'var(--accent-unsent-ink)', mine: 'var(--accent-personal-ink)' };
/** Whole under the band's, broken under what it didn't take, nothing under mine. */
export const UNDER_OF: Record<Whose, 'solid' | 'dashed' | null> = { band: 'solid', unsent: 'dashed', mine: null };

/** A few words on the page; longer ones are a note, whole, under their line. */
export const TEXT_MAX = 28;
/** For one person on one song (migration 334). */
export const MARKS_MAX = 500;

export interface Spot extends Place { r: Room; /** A bar closed by a repeat or an end sign: how much of it that sign takes. */ end?: number; /** Under a chart's bar, inside its cell: the strip where "2×" and "D.S. al Coda" are printed. */ foot?: number }
/** The page being read, in its own px. */
export interface PencilPage {
  view: 'words' | 'chart' | 'score';
  /** Every word, or every bar. */
  places: Spot[];
  /** A score's notes; none on the words and the chart. */
  notes: NoteSpot[];
  /** Printed around the notes: chords, words, signs. */
  printed: Rect[];
  width: number;
  part: string | null;
  parts: string[];
  /** The size of what is written, in px. */
  px: number;
  /** How wide words are when written. */
  wide: (t: string) => number;
}
export interface Drawn {
  src: PencilMark;
  k: Kind;
  t?: string;
  /** A piece for each line it runs over. */
  shapes: Shape[];
  /** A line drawn by hand. */
  pts?: [number, number][];
  /** Its word, bar or note, for a tap on it. */
  from: number;
  to: number;
  on: 'place' | 'note';
}
export interface OnPage {
  drawn: Drawn[];
  /** Their word, bar or note is gone. */
  lost: PencilMark[];
  /** Written on one time of a repeated bar, and it is written once here. */
  once: number;
  /** On the whole bar: the note under them changed. */
  moved: number;
}

export const isKind = (k: string): k is Kind => ['marker', 'breath', 'stop', 'circle', 'hold', 'louder', 'softer', 'text', 'draw'].includes(k);
const HAIR = (k: string) => k === 'louder' || k === 'softer';
/** What holds a line drawn on a note: its place, as tall as the staff. */
export const staffRoom = (n: NoteSpot): Room => ({ left: n.x, top: n.lines[0], width: n.w, height: n.lines[1] - n.lines[0] });

/** Which marks belong to this view: the words', the bars' or the notes'. */
export const viewOf = (m: Mark): 'words' | 'bars' | 'notes' | 'paper' => (m.a.startsWith('c|') ? 'bars' : m.a.startsWith('n|') ? 'notes' : m.a.startsWith('p|') ? 'paper' : 'words');

/** From one place to another, line by line. */
export function rowsBetween(list: Spot[], from: number, to: number): Shape[] {
  const out: Shape[] = [];
  for (const { r } of list.slice(from, to + 1)) {
    const l = out[out.length - 1];
    if (l && Math.abs(l.y - r.top) < 6 && r.left > l.x) l.w = r.left + r.width - l.x;
    else out.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  }
  return out;
}
/** A hairpin goes on opening across a line break. */
const opened = (k: Kind, rows: Shape[]): Shape[] => {
  const all = rows.reduce((n, r) => n + r.w, 0) || 1;
  let done = 0;
  return rows.map((r) => {
    const a = done / all;
    done += r.w;
    const z = done / all;
    return { ...r, open: k === 'louder' ? [a, z] : [1 - a, 1 - z] };
  });
};

/** Where a mark goes on words, or on a chart's or a score's bar. */
function onPlaces(k: Kind, t: string | undefined, page: PencilPage, from: number, to: number, under: boolean): Shape[] {
  const bar = page.view !== 'words';
  const rows = rowsBetween(page.places, from, to);
  /** The bars themselves, without what is printed under them: what goes around a chord or at its side. */
  const own = bar ? rowsBetween(page.places.map((p) => (p.foot ? { ...p, r: { ...p.r, height: p.r.height - p.foot } } : p)), from, to) : rows;
  const f = page.px / 15;
  const { r } = page.places[from];
  // On a score a mark at the end of a bar stands over the notes that are there.
  const x1 = r.left + r.width - (page.places[from].end ?? 0);
  const top = Math.min(Infinity, ...page.notes.filter((n) => n.x < x1 && n.x + n.w > x1 - 32 && n.lines[1] > r.top && n.lines[0] < r.top + r.height).map((n) => n.ink[0]));
  const low = r.top + r.height;
  const floor = low - (page.places[from].foot ?? 0);
  if (k === 'marker') return rows.map((q) => (bar ? { x: q.x + 2, y: q.y + 2, w: q.w - 4, h: q.h - 4 } : { x: q.x - 3, y: q.y + 1, w: q.w + 6, h: q.h - 2 }));
  if (k === 'circle') return own.map((q) => (bar ? { x: q.x + 2, y: q.y + q.h - Math.min(q.h, 50), w: q.w - 6, h: Math.min(q.h, 50) - 2 } : { x: q.x - 7, y: q.y - 2, w: q.w + 14, h: q.h + 3 }));
  if (HAIR(k)) return opened(k, own.map((q) => ({ x: q.x, y: q.y + q.h - (page.places[from].foot ? 12 : bar ? 6 : 2), w: Math.max(from === to ? 36 : 24, q.w - (bar ? 10 : 0)), h: from === to ? 9 : 12 })));
  if (k === 'hold') return [bar ? { x: x1 - 26, y: Math.min(floor - 54, top - 13), w: 20, h: 11 } : { x: x1 - 20 * f, y: r.top - 6 * f, w: 20 * f, h: 11 * f }];
  if (k === 'text') return [{ x: Math.max(0, Math.min(r.left, page.width - page.wide(t ?? ''))), y: low - (bar ? 8 : 2) + (under ? 9 : 0), w: page.wide(t ?? ''), h: Math.round(page.px * 1.2) }];
  return [bar ? { x: x1 - 16, y: Math.min(floor - 52, top - 15), w: 11, h: 14 } : { x: r.left - 9 * f, y: r.top - 8 * f, w: 11 * f, h: 14 * f }];
}
/** Words written on their own spot. */
const loose = (page: PencilPage, m: PencilMark, r: Room, bar: boolean): Shape[] => {
  const [x, y] = spotIn(m.d!, r, bar);
  const w = page.wide(m.t ?? '');
  const h = Math.round(page.px * 1.2);
  return [{ x: Math.max(0, Math.min(x, page.width - w)), y: Math.max(0, y - h / 2), w, h }];
};

/** Every mark that has a place on this page. `lyrics`: the words as they read now. */
export function putOn(marks: PencilMark[], page: PencilPage, lyrics: string): OnPage {
  const out: OnPage = { drawn: [], lost: [], once: 0, moved: 0 };
  const known = marks.filter((m) => isKind(m.k));
  if (page.view === 'words') {
    const mine = known.filter((m) => viewOf(m) === 'words');
    // The words may have been corrected since: each mark is looked for again, and never put on another word.
    const { on, lost } = rehook(mine.map((m, i) => ({ a: m.a, w: m.w, l: m.l, o: m.o, i })), lyrics);
    const ends = new Map(rehook(mine.flatMap((m, i) => (m.to ? [{ a: m.to, o: m.o, i }] : [])) as (Hook & { i: number })[], lyrics).on.map((x) => [x.i, x.a]));
    const at = onWords(on.map((x) => ({ a: x.a, k: mine[x.i].k, to: ends.get(x.i), src: mine[x.i] })), page.places);
    out.lost = [...lost.map((x) => mine[x.i]), ...at.lost.map((x) => x.src)];
    const under = new Set(at.held.filter((h) => HAIR(h.m.k)).flatMap((h) => Array.from({ length: h.to - h.from + 1 }, (_, i) => h.from + i)));
    out.drawn = at.held.map(({ m: { src }, from, to }) => one(src, page, from, to, under.has(from)));
    return out;
  }
  const mine = known.filter((m) => viewOf(m) === 'bars' || (page.view === 'score' && viewOf(m) === 'notes'));
  const s = show(mine, page.notes, page.places, page.view === 'score' ? page.part : null, page.parts);
  // A line drawn on a chart's bars stays there; one whose note is gone has nothing to follow.
  const bars = s.bars.filter((h) => h.m.k !== 'draw' || (page.view === 'chart' && !h.bar));
  out.lost = [...new Set([...s.lost, ...s.bars.filter((h) => h.m.k === 'draw' && h.bar).map((h) => h.m)])];
  out.once = new Set(s.once).size;
  out.moved = new Set(bars.filter((h) => h.bar).map((h) => h.m)).size;
  out.drawn = [...bars.map((h) => one(h.m, page, h.from, h.to, false, h.bar)), ...s.held.map((h) => noted(h, page))];
  return out;
}
function one(src: PencilMark, page: PencilPage, from: number, to: number, under: boolean, moved = false): Drawn {
  const k = src.k as Kind;
  const base = { src, k, t: src.t, from, to, on: 'place' as const };
  const a = page.places[from].r;
  if (k === 'draw') return { ...base, shapes: [], pts: laid(src.d ?? '', a, page.places[to].r) };
  if (k === 'text' && src.d && !moved) return { ...base, shapes: loose(page, src, a, page.view !== 'words') };
  return { ...base, shapes: onPlaces(k, src.t, page, from, to, under) };
}
function noted({ m: src, from, to, oneStaff }: Held<PencilMark>, page: PencilPage): Drawn {
  const k = src.k as Kind;
  const base = { src, k, t: src.t, from, to, on: 'note' as const };
  const a = staffRoom(page.notes[from]);
  if (k === 'draw') return { ...base, shapes: [], pts: laid(src.d ?? '', a, staffRoom(page.notes[to]), oneStaff) };
  if (k === 'text' && src.d) return { ...base, shapes: loose(page, src, a, false) };
  return { ...base, shapes: shapesOf(k, page.notes, from, to, page.printed, page.width, src.t) };
}

const far = (s: { x: number; y: number; w: number; h: number }, x: number, y: number) => Math.hypot(Math.max(s.x - x, 0, x - s.x - s.w), Math.max(s.y - y, 0, y - s.y - s.h));
const farLine = (l: [number, number][], x: number, y: number) =>
  l.reduce((best, [bx, by], i) => {
    const [ax, ay] = l[Math.max(0, i - 1)];
    const n = (bx - ax) ** 2 + (by - ay) ** 2;
    const f = n ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / n)) : 0;
    return Math.min(best, Math.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay)));
  }, Infinity);
const distance = (d: Drawn, x: number, y: number) => (d.pts ? farLine(d.pts, x, y) : Math.min(Infinity, ...d.shapes.map((s) => far(s, x, y))));
const area = (d: Drawn) => (d.pts ? 0 : d.k === 'marker' ? 1e6 : d.shapes.reduce((n, s) => n + s.w * s.h, 0));

/** The eraser on a point. A tap: the nearest and smallest. Pulled: whatever it goes over, and what is written on the word under it. */
export function under(drawn: Drawn[], page: PencilPage, x: number, y: number, tap: boolean): PencilMark[] {
  const near = drawn.map((d) => ({ d, n: distance(d, x, y) })).filter((h) => h.n <= (tap ? 22 : 7));
  if (tap) {
    near.sort((a, b) => Math.max(0, a.n - 8) - Math.max(0, b.n - 8) || area(a.d) - area(b.d));
    return near.length ? [near[0].d.src] : [];
  }
  const at = page.view === 'score' ? [] : page.places.flatMap((p, i) => (far({ x: p.r.left, y: p.r.top, w: p.r.width, h: p.r.height }, x, y) < 2 ? [i] : []));
  return [...new Set([...near.map((h) => h.d.src), ...drawn.filter((d) => !d.pts && !(d.k === 'text' && d.src.d) && d.on === 'place' && at.some((i) => i >= d.from && i <= d.to)).map((d) => d.src)])];
}
/** Words already written under a finger; a line drawn by hand under it. */
export const textAt = (drawn: Drawn[], x: number, y: number): Drawn | null => drawn.filter((d) => d.k === 'text').map((d) => ({ d, n: distance(d, x, y) })).filter((h) => h.n < 12).sort((a, b) => a.n - b.n)[0]?.d ?? null;
export const lineAt = (drawn: Drawn[], x: number, y: number): PencilMark | null => [...drawn].reverse().find((d) => d.pts && farLine(d.pts, x, y) < 18)?.src ?? null;

/** The word, bar or note nearest to a point. */
export function nearest(list: Spot[], x: number, y: number, d = 32): number {
  let best = -1;
  list.forEach(({ r }, i) => {
    const e = Math.hypot(Math.max(r.left - x, 0, x - r.left - r.width), Math.max(r.top - y, 0, y - r.top - r.height) * 1.5);
    if (e < d) {
      d = e;
      best = i;
    }
  });
  return best;
}

/** With its word and its line's number, when it is on words. */
const hooked = (m: PencilMark, lyrics: string): PencilMark => {
  if (viewOf(m) !== 'words' || m.w !== undefined) return m;
  const [at, end] = [m.a, m.to].map((a) => (a ? rehook<Hook>([{ a }], lyrics).on[0] : undefined));
  // Both of its lines: the one it starts on and the one it ends on.
  const o = [...new Set([...(at?.o ?? []), ...(end?.o ?? [])])];
  return at ? { ...m, a: at.a, w: at.w, l: at.l, ...(o.length ? { o } : {}) } : m;
};
const heldOn = (o: OnPage, on: 'place' | 'note'): Held<PencilMark>[] => o.drawn.filter((d) => d.on === on).map((d) => ({ m: d.src, from: d.from, to: d.to }));

/** A tool used on places i to j. A tap on its own mark rubs it out; a pull always writes. */
export function applyTool(all: PencilMark[], o: OnPage, page: PencilPage, k: Kind, i: number, j: number, notes: boolean, lyrics: string, color?: string): PencilMark[] {
  const list = notes ? page.notes : page.places;
  return onNotes(all, heldOn(o, notes ? 'note' : 'place').filter((h) => !(h.m.k === 'text' && h.m.d)), list, k, i, j, k === 'marker' ? color : undefined).map((m) => (all.includes(m) ? m : hooked(m, lyrics)));
}
/** A line drawn by hand: held by the first and the last thing it passes by. */
export function drawOn(all: PencilMark[], page: PencilPage, line: [number, number][], lyrics: string): PencilMark[] {
  const spots = page.view === 'score' ? page.notes.map((n) => ({ a: n.a, r: staffRoom(n) })) : page.places;
  const rooms = spots.map((s) => s.r);
  const at = heldBy(line, rooms);
  if (!at) return all;
  const [from, to] = at;
  return [...all, hooked({ a: spots[from].a, k: 'draw', ...(to > from ? { to: spots[to].a } : {}), d: keep(line, rooms[from], rooms[to]) }, lyrics)];
}
/** Words in an empty spot, held by what is nearest. */
export function spotFor(page: PencilPage, notes: boolean, x: number, y: number, lyrics: string): PencilMark | null {
  const spots = notes ? page.notes.map((n) => ({ a: n.a, r: staffRoom(n) })) : page.places;
  const i = heldBy([[x, y]], spots.map((s) => s.r))?.[0];
  if (i === undefined) return null;
  return hooked({ a: spots[i].a, k: 'text', d: spotFrom([x, y], spots[i].r, spots[i].a.startsWith('c|')) }, lyrics);
}
/** Words under a word, a bar or a note. */
export const textUnder = (a: string, lyrics: string): PencilMark => hooked({ a, k: 'text' }, lyrics);

/** A mark as it is written, to tell two apart: whose list it is in and whether it got there don't count. */
const written = (m: PencilMark) => JSON.stringify(m, (k, v) => (k === 'id' || k === 'band' || k === 'unsent' ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
export const sameMark = (a: PencilMark, b: PencilMark): boolean => written(a) === written(b);
/**
 * One step taken back: only the marks that step changed, and only those still as it left them. What was
 * written or changed meanwhile (another admin, another device of mine) stays.
 */
export function undone(now: PencilMark[], { before, after }: { before: PencilMark[]; after: PencilMark[] }): PencilMark[] {
  const had = new Map(before.map((m) => [m.id, m]));
  const made = new Map(after.map((m) => [m.id, m]));
  const here = new Set(now.map((m) => m.id));
  return [
    ...now.flatMap((m) => {
      const step = made.get(m.id);
      const was = had.get(m.id);
      if (!step || !sameMark(m, step) || (was && sameMark(was, step))) return [m];
      return was ? [was] : [];
    }),
    ...before.filter((m) => !made.has(m.id) && !here.has(m.id)),
  ];
}
export { RANGE };
