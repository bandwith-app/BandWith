import { parseLyrics } from '@/lib/lyrics';
import { lyricsLineText } from '@/lib/personalNotes';
import { normalizeLyrics } from '@/lib/songFormat';

/**
 * Where a mark sits on the words of a song (a band sign, a color, a musician's
 * pencil), and how it is found again when the words changed elsewhere: an old
 * app, a proposal, a conflict settled another way. One function, called when a
 * song is read, saved and merged. It never puts a mark on another word: one
 * that can't be placed is given back in `lost`, for the person to decide.
 */
export interface Hook {
  /** "the line's words|which line with those words|which word". A section's name: "its name|which one|-1". */
  a: string;
  /** The word itself; for a section's name, the first line under it (a section renamed is found by it). */
  w?: string;
  /** The written line it was on when last saved (blank lines not counted): a help, never the proof. */
  l?: number;
  /**
   * The other lines that read almost like its own when it was last saved. They
   * were there already: with its line gone, none of them is its line corrected.
   * Only this can tell: with a line added above, one of them is where it was.
   */
  o?: string[];
}

export interface Placed<M extends Hook> {
  /** Each with its anchor as the song reads now. */
  on: M[];
  /** Kept as saved, and shown to nobody: their word isn't in the song. */
  lost: M[];
}

interface Line {
  l: number;
  key: string;
  occ: number;
  words: string[];
  /** On a section's name: the first line under it. */
  under?: string;
  /** `likeIt`, worked out once. */
  like?: string[];
}

const fold = (w: string) => w.normalize('NFC').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || w.toLowerCase();
const split = (key: string) => key.split(' ').filter(Boolean);

/** The written lines, section names among them, each counted as the signs count them. */
function linesOf(lyrics: string | null | undefined): { lines: Line[]; heads: Line[] } {
  const lines: Line[] = [];
  const heads: Line[] = [];
  const seen = new Map<string, number>();
  const nth = (key: string) => {
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n;
  };
  let l = 0;
  for (const s of parseLyrics(normalizeLyrics(lyrics ?? ''))) {
    let head: Line | null = null;
    if (s.name) {
      const key = s.name.trim().toLowerCase();
      heads.push((head = { l: l++, key, occ: nth(`#${key}`), words: [s.name.trim()] }));
    }
    for (const raw of s.lines) {
      if (!raw.trim()) continue;
      const text = lyricsLineText(raw);
      const at = l++;
      if (!text) continue;
      const key = text.toLowerCase();
      lines.push({ l: at, key, occ: nth(key), words: text.split(' ') });
      if (head) {
        head.under = key;
        head = null;
      }
    }
  }
  return { lines, heads };
}

const parsed = (a: string): { key: string; occ: number; word: number } | null => {
  const j = a.lastIndexOf('|');
  const i = a.lastIndexOf('|', j - 1);
  const word = Number(a.slice(j + 1));
  const occ = Number(a.slice(i + 1, j));
  return i > 0 && j > i + 1 && Number.isInteger(word) && Number.isInteger(occ) && word >= -1 && occ >= 0 ? { key: a.slice(0, i), occ, word } : null;
};

const hookOn = (x: Line, word: number, lines: Line[]): Hook => {
  const o = word < 0 ? [] : likeIt(x, lines);
  return { a: `${x.key}|${x.occ}|${word}`, w: word < 0 ? x.under ?? '' : x.words[word], l: x.l, ...(o.length ? { o } : {}) };
};

/** The anchor of a word, by the line's number (blank ones not counted); word -1: a section's name. */
export function hookAt(lyrics: string, l: number, word: number): Hook | null {
  const { lines, heads } = linesOf(lyrics);
  const x = (word < 0 ? heads : lines).find((y) => y.l === l);
  return x && (word < 0 || word < x.words.length) ? hookOn(x, word, lines) : null;
}

/** An anchor as line and word, the way signs and colors are counted. */
export const placeOf = (m: Hook): { l: number; w: number } => ({ l: m.l ?? -1, w: parsed(m.a)?.word ?? -1 });

/** Which words of `now` the words of `was` are, in order (-1: none of them). */
function same(was: string[], now: string[]): number[] {
  const m = now.length + 1;
  const best = new Uint16Array((was.length + 1) * m);
  for (let i = was.length - 1; i >= 0; i--)
    for (let j = now.length - 1; j >= 0; j--) best[i * m + j] = was[i] === now[j] ? 1 + best[(i + 1) * m + j + 1] : Math.max(best[(i + 1) * m + j], best[i * m + j + 1]);
  const out = was.map(() => -1);
  for (let i = 0, j = 0; i < was.length && j < now.length; )
    if (was[i] === now[j]) out[i++] = j++;
    else if (best[(i + 1) * m + j] >= best[i * m + j + 1]) i++;
    else j++;
  return out;
}

/** At most this far from where it was, and with this many of its words. */
const NEAR = 3;
const ALIKE = 0.6;
/** As many as are kept with a mark, the closest first. */
export const MOST_ALIKE = 6;

/** How much of two lines is the same, 0 to 1. */
const likeness = (to: number[], now: string[]) => to.filter((j) => j >= 0).length / Math.max(to.length, now.length);
const linesAlike = (a: string[], b: string[]) => likeness(same(a, b), b);

/** The other lines that could be taken for this one, were it gone. */
function likeIt(x: Line, lines: Line[]): string[] {
  if (x.like) return x.like;
  const own = x.words.map(fold);
  const all = lines.filter((y) => y.key !== x.key && linesAlike(own, y.words.map(fold)) >= ALIKE).sort((p, q) => Math.abs(p.l - x.l) - Math.abs(q.l - x.l) || p.l - q.l);
  return (x.like = [...new Set(all.map((y) => y.key))].slice(0, MOST_ALIKE));
}

/** The closest to the line it was on; with two as close, neither. No line known: only one there. */
function closest(all: Line[], l: number | undefined): Line | null {
  if (all.length < 2) return all[0] ?? null;
  if (l === undefined) return null;
  const by = [...all].sort((x, y) => Math.abs(x.l - l) - Math.abs(y.l - l));
  return Math.abs(by[0].l - l) === Math.abs(by[1].l - l) ? null : by[0];
}

function find(m: Hook, lines: Line[], heads: Line[]): Hook | null {
  const at = parsed(m.a);
  if (!at) return null;
  if (at.word < 0) {
    const named = heads.filter((h) => h.key === at.key);
    const h = named.find((x) => x.occ === at.occ) ?? closest(named, m.l) ?? (named.length || !m.w ? null : closest(heads.filter((x) => x.under === m.w), m.l));
    return h && hookOn(h, -1, lines);
  }
  const alike = lines.filter((x) => x.key === at.key);
  const line = alike.find((x) => x.occ === at.occ) ?? closest(alike, m.l);
  if (line) return at.word < line.words.length ? hookOn(line, at.word, lines) : null;
  if (alike.length) return null;
  // The line was corrected: the one that reads most like it, close to where it was.
  const was = split(at.key).map(fold);
  if (at.word >= was.length) return null;
  const here = new Set(lines.map((x) => x.key));
  // Others that read like it, and are gone too: a line may be one of them, corrected.
  const others = (m.o ?? []).filter((k) => !here.has(k)).map((k) => split(k).map(fold));
  const near = lines
    .filter((x) => (m.l === undefined || Math.abs(x.l - m.l) <= NEAR) && !m.o?.includes(x.key))
    .map((x) => {
      const now = x.words.map(fold);
      const to = same(was, now);
      return { x, now, to, k: likeness(to, now) };
    })
    .filter((r) => r.k >= ALIKE && !others.some((o) => linesAlike(o, r.now) >= r.k));
  const top = Math.max(0, ...near.map((r) => r.k));
  const x = closest(near.filter((r) => r.k === top).map((r) => r.x), m.l);
  const hit = near.find((r) => r.x === x);
  if (!hit) return null;
  if (hit.to[at.word] >= 0) return hookOn(hit.x, hit.to[at.word], lines);
  // Its word moved inside the line…
  const w = was[at.word];
  const there = hit.now.map((t, j) => (t === w && !hit.to.includes(j) ? j : -1)).filter((j) => j >= 0);
  if (there.length) {
    const by = there.sort((p, q) => Math.abs(p - at.word) - Math.abs(q - at.word));
    return by.length > 1 && Math.abs(by[0] - at.word) === Math.abs(by[1] - at.word) ? null : hookOn(hit.x, by[0], lines);
  }
  // …or was corrected: the one word that stands where it stood, between the same two.
  const before = at.word ? hit.to[at.word - 1] : -1;
  const after = at.word < was.length - 1 ? hit.to[at.word + 1] : hit.now.length;
  if ((at.word && before < 0) || after < 0) return null;
  return after - before === 2 ? hookOn(hit.x, before + 1, lines) : null;
}

/** Each mark on its word as the song reads now. */
export function rehook<M extends Hook>(marks: readonly M[], lyrics: string | null | undefined): Placed<M> {
  const { lines, heads } = marks.length ? linesOf(lyrics) : { lines: [], heads: [] };
  const out: Placed<M> = { on: [], lost: [] };
  for (const m of marks) {
    const to = find(m, lines, heads);
    if (to) out.on.push(to.a === m.a && to.w === m.w && to.l === m.l && String(to.o) === String(m.o) ? m : { ...m, o: undefined, ...to });
    else out.lost.push(m);
  }
  return out;
}
