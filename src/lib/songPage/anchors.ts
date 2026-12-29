/**
 * Where a pencil mark is held.
 * "line words|occurrence|word": a word of the song. "c|section:bar": a bar, on the chart and on everyone's score.
 * "n|part|section:bar|time": a note of one part, by its time in the bar, so it stays there in any key, size or screen.
 * On the part's second staff "s1" follows, and so on; "s0+": on the notes put over that staff, a tab, in a key it can't be played in whole.
 * In a key without them it is on the same note of the tab.
 * A bar played more than once, written in full, adds which time ("1:3:2"); without it, every time.
 * "p|page|x,y": a point of a PDF's page or of a photo, as parts of its width and height (paperMarks.tsx); `f` is the file.
 * `to` is the other end of a stroke, `d` a drawn line.
 */
export interface Mark { a: string; k: string; t?: string; /** The last word, bar or note of a stroke over several. */ to?: string; d?: string; /** Which of the song's files its page is of. */ f?: string }
export interface Place { a: string }
const CELL = /^(c\||n\|[^|]*\|)(\d+:\d+)(?::(\d+))?/;
/** The same place, whichever time it is played. */
export const everyTime = (a: string) => a.replace(CELL, '$1$2');
export const barOfNote = (a: string) => a.replace(/^n\|[^|]*\|([^|]*)\|.*$/, 'c|$1');
export const partOf = (a: string) => a.match(/^n\|([^|]*)\|/)?.[1];
/** Bars written in full: the first time gets its number too, when there is a second. */
export function numbered(keys: string[]): string[] { const more = new Set(keys.filter((k) => CELL.exec(k)?.[3]).map(everyTime).map((k) => barOfNote(k))); return keys.map((k) => (CELL.exec(k)?.[3] || !more.has(barOfNote(k)) ? k : k.replace(CELL, '$1$2:1'))); }
/** A note's staff, as its place says it. */
export const staffName = (staff: number, added = false) => (added ? `s${staff}+` : staff ? `s${staff}` : '');
/** On the notes put over a tab: the same note on the tab. */
const onTab = (a: string) => a.replace(/(?:s0|(s\d+))\+$/, '$1');
const staffOf = (a: string) => a.replace(/^.*\|[\d.]+/, '');
const at = (a: string, p: Place) => p.a === a || everyTime(p.a) === a;

export interface Held<M extends Mark = Mark> { m: M; /** Indexes in the places shown. */ from: number; to: number; /** Its note is gone: it stands on the bar. */ bar?: boolean; /** Over two staves, and one of them isn't here. */ oneStaff?: boolean }
export interface Shown<M extends Mark = Mark> { held: Held<M>[]; bars: Held<M>[]; /** Its place is gone. */ lost: M[]; /** It belongs to one time only, and the bar is written once here. */ once: M[] }
/** What shows on this page. `notes` and `bars`: the places on it; `parts`: the score's. */
export function show<M extends Mark>(marks: M[], notes: Place[], bars: Place[], part: string | null, parts: string[]): Shown<M> {
  const out: Shown<M> = { held: [], bars: [], lost: [], once: [] };
  const onBar = (m: M, a: string, moved: boolean) => { const is = bars.flatMap((b, i) => (at(a, b) ? [i] : [])); if (is.length) is.forEach((i) => { const e = m.to?.startsWith('c|') ? bars.findIndex((b, j) => j >= i && at(m.to!, b)) : i; out.bars.push({ m, from: i, to: e < 0 ? i : e, ...(moved ? { bar: true } : {}) }); }); else if (bars.some((b) => at(everyTime(a), b))) out.once.push(m); else out.lost.push(m); };
  for (const m of marks) {
    if (m.a.startsWith('c|')) { onBar(m, m.a, false); continue; }
    const p = partOf(m.a); if (p === undefined || part === null) continue;
    if (p !== part) { if (!parts.includes(p)) out.lost.push(m); continue; }
    const here = (a: string) => (notes.some((n) => at(a, n)) ? a : onTab(a));
    const a = here(m.a), to = m.to && here(m.to), is = notes.flatMap((n, i) => (at(a, n) ? [i] : []));
    const oneStaff = !!m.to && !!to && staffOf(m.a) !== staffOf(m.to) && staffOf(a) === staffOf(to);
    if (!is.length) { onBar(m, barOfNote(m.a), true); continue; }
    for (const from of is) { const e = to ? notes.findIndex((n, i) => i >= from && at(to, n)) : from; out.held.push({ m, from, to: e < 0 ? from : e, ...(oneStaff ? { oneStaff } : {}) }); }
  }
  return out;
}
/** The same on the words. A stroke whose last word is gone stays on its first. */
export function onWords<M extends Mark>(marks: M[], words: Place[]): { held: Held<M>[]; lost: M[] } {
  const i = new Map(words.map((w, n) => [w.a, n])), held: Held<M>[] = [], lost: M[] = [];
  for (const m of marks) { const from = i.get(m.a); if (from === undefined) lost.push(m); else held.push({ m, from, to: Math.max(from, (m.to && i.get(m.to)) || from) }); }
  return { held, lost };
}
/** Strokes that cover several words, bars or notes; the others sit on one. */
export const RANGE = ['marker', 'circle', 'louder', 'softer'];
const HAIR = ['louder', 'softer'];
/** A tool used on places i to j. A tap on its own mark rubs it out; a pull always writes, in place of what it meets. */
export function onNotes<M extends Mark>(all: M[], shown: Held<M>[], notes: Place[], k: M['k'], i: number, j: number, t?: string): M[] {
  let [from, to] = RANGE.includes(k) ? [Math.min(i, j), Math.max(i, j)] : [j, j], over = (h: Held<M>) => h.from <= to && h.to >= from;
  const same = shown.filter((h) => h.m.k === k && (k !== 'marker' || h.m.t === t) && (i === j || !RANGE.includes(k)) && over(h));
  const gone = new Set<M>(same.map((h) => h.m)); if (gone.size) return all.filter((m) => !gone.has(m));
  // A highlight pulled on from one of the same colour is one stroke.
  if (k === 'marker') shown.forEach((h) => { if (h.m.k === k && h.m.t === t && over(h)) { from = Math.min(from, h.from); to = Math.max(to, h.to); gone.add(h.m); } });
  // One hairpin at a time; a new colour takes the place of what it covers.
  shown.forEach((h) => { if (HAIR.includes(k) ? HAIR.includes(h.m.k) && over(h) : k === 'marker' ? h.m.k === k && h.from >= from && h.to <= to : k === h.m.k && over(h)) gone.add(h.m); });
  return [...all.filter((m) => !gone.has(m)), { a: notes[from].a, k, ...(to > from ? { to: notes[to].a } : {}), ...(t ? { t } : {}) } as M];
}
