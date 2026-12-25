import type { VoiceTag } from '@/lib/voiceParts';
import { chordStarts } from './bandSigns';
import type { Model, Tok } from './words';

/**
 * The band's own colours on a song: chosen on a big screen, read on every one. Not the pink of the personal pencil, nor the lime of Play,
 * and each readable on the light and on the dark page (html.py: --ink-*).
 */
export type Ink = 'blue' | 'teal' | 'green' | 'gold' | 'orange' | 'violet' | 'grey';
export const BAND_INKS: [Ink, string][] = [['blue', 'Blue'], ['teal', 'Teal'], ['green', 'Green'], ['gold', 'Gold'], ['orange', 'Orange'], ['violet', 'Violet'], ['grey', 'Grey']];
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
/** Where they fall on the drawn song: the line as the app numbers it, the word in it, and its chord's place in the line (-1: none). */
export const tintsOnWords = (tints: Tint[], lyrics: string) => (tints.length ? chordStarts(lyrics).flatMap((x) => tints.filter((t) => t.l === x.l).map((t) => { const word = Math.min(t.w, x.words - 1); return { line: x.at, word, chord: x.starts.indexOf(word), c: t.c, k: t.k }; })) : []);
