import type { VoiceTag } from '@/lib/voiceParts';
import { chordStarts } from './bandSigns';
import type { Model, Tok } from './words';

/**
 * The band's own colours on a song: chosen on a big screen, read on every one. Not the pink of the personal pencil, nor the lime of Play,
 * and each readable on the light and on the dark page (styles/band-styles.css: --ink-*). No orange
 * and no gold among them (ASPETTO.md): wine and olive, measured apart from the others in both themes.
 */
export type Ink = 'blue' | 'teal' | 'green' | 'violet' | 'wine' | 'olive' | 'grey';
export const BAND_INKS: [Ink, string][] = [['blue', 'Blue'], ['teal', 'Teal'], ['green', 'Green'], ['violet', 'Violet'], ['wine', 'Wine'], ['olive', 'Olive'], ['grey', 'Gray']];
export const inkVar = (i?: Ink) => (i ? `var(--ink-${i})` : undefined);
/** What a whole song can colour: its chords, and the line under each style. */
export type Inks = Partial<Record<VoiceTag | 'chords', Ink>>;
/** One word: which written line (blank ones not counted) and which word of it. `c`: the word's colour; `k`: its chord's. */
export interface Tint { l: number; w: number; c?: Ink; k?: Ink }
const sorted = (t: Tint[]) => [...t].sort((a, b) => a.l - b.l || a.w - b.w);
export const sameTints = (a: Tint[], b: Tint[]) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
export const tintAt = (t: Tint[], l: number, w: number) => t.find((x) => x.l === l && x.w === w);
/** `ink` undefined takes the colour off. */
export function withTint(all: Tint[], at: { l: number; w: number }[], what: 'c' | 'k', ink?: Ink): Tint[] {
  const key = (x: { l: number; w: number }) => `${x.l}:${x.w}`, on = new Set(at.map(key)), out = all.filter((x) => !on.has(key(x)));
  for (const p of at) { const { l, w } = p, was = tintAt(all, l, w), x: Tint = { l, w, c: was?.c, k: was?.k, [what]: ink }; if (x.c || x.k) out.push({ l, w, ...(x.c ? { c: x.c } : {}), ...(x.k ? { k: x.k } : {}) }); }
  return sorted(out);
}
/** While the words are typed, a colour is carried by its word, like a chord or a sign. */
export function tintToks(plain: string, tints: Tint[]): Tok[] {
  let at = 0, l = -1; const out: Tok[] = [];
  for (const line of plain.split('\n')) {
    if (line.trim()) { l++; const ws = [...line.matchAll(/\S+/g)]; for (const t of tints) if (t.l === l && ws[t.w]) out.push({ o: at + ws[t.w].index!, c: '', tint: { ...(t.c ? { c: t.c } : {}), ...(t.k ? { k: t.k } : {}) } }); }
    at += line.length + 1;
  }
  return out;
}
export function tintsOf(m: Model, toks: Tok[]): Tint[] {
  const out: Tint[] = [];
  for (const k of toks) {
    if (!k.tint) continue;
    const a = m.plain.lastIndexOf('\n', k.o - 1) + 1, b = m.plain.indexOf('\n', k.o), line = m.plain.slice(a, b < 0 ? undefined : b); if (!line.trim()) continue;
    const l = m.plain.slice(0, a).split('\n').filter((x) => x.trim()).length, w = Math.min((line.slice(0, k.o - a).match(/\S+(?=\s)/g) || []).length, line.trim().split(/\s+/).length - 1);
    if (!tintAt(out, l, w)) out.push({ l, w, ...k.tint });
  }
  return sorted(out);
}
/** The colors of a drawn line: by word, and by chord of the line. */
/** `changed`: the ones another version of the song doesn't have (SongDiff). */
export interface LineInks { words: Map<number, Ink>; chords: Map<number, Ink>; changed?: { words: Set<number>; chords: Set<number> } }
/** Where they fall on the drawn song: by line as the app numbers it ("section:line"). A word with two chords colors both. */
export function inksOnLines(tints: Tint[], lyrics: string): Map<string, LineInks> {
  const out = new Map<string, LineInks>();
  if (!tints.length) return out;
  for (const x of chordStarts(lyrics)) for (const t of tints) {
    if (t.l !== x.l) continue;
    const word = Math.min(t.w, x.words - 1), at = out.get(x.at) ?? { words: new Map(), chords: new Map() };
    if (t.c) at.words.set(word, t.c);
    if (t.k) x.starts.forEach((w, j) => { if (w === word) at.chords.set(j, t.k!); });
    out.set(x.at, at);
  }
  return out;
}
/** Where a text stands in the words of its line: the last word begun (-1: none), and whether it is still going on. */
export interface WordAt { n: number; open: boolean }
export const LINE_START: WordAt = { n: -1, open: false };
/** A text in pieces, each with the number of its word (-1: a space). */
export function inWords(text: string, from: WordAt): { pieces: { text: string; word: number }[]; to: WordAt } {
  let { n, open } = from;
  const pieces = text.split(/(\s+)/).filter(Boolean).map((p) => {
    if (/\s/.test(p[0])) { open = false; return { text: p, word: -1 }; }
    if (!open) n++;
    open = true; return { text: p, word: n };
  });
  return { pieces, to: { n, open } };
}
