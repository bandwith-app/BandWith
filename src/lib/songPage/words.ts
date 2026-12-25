import { isChordToken } from '@/lib/lyrics';
import type { Ink } from './inks';

/** A chord and where it sits in the words. `soft`: it was at a word's start, so it goes back to one if letters are typed in front. `lost`: its word was deleted; the next word typed there takes it, else it goes. */
export interface Tok { o: number; c: string; soft?: boolean; lost?: boolean; /** A band sign: it goes with its word, and is never written in the words. */ sign?: { t?: string; hold?: boolean }; /** The band's colour on its word (`c`) and on its chord (`k`): it goes with them too. */ tint?: { c?: Ink; k?: Ink } }
export interface Model { plain: string; toks: Tok[] }
const CH = /\[([^\]\s]{1,16})\]/g;
const space = (c: string | undefined) => c === undefined || /\s/.test(c);

/** "[Am]Hello [G]you" → "Hello you" + chords. A line of chords alone stays as written. */
export function read(text: string): Model {
  const toks: Tok[] = [], out: string[] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    let plain = '';
    const found: Tok[] = [];
    let last = 0;
    for (const m of line.matchAll(CH)) { if (!isChordToken(m[1])) continue; plain += line.slice(last, m.index); found.push({ o: at + plain.length, c: m[1] }); last = m.index! + m[0].length; }
    plain += line.slice(last);
    if (/[\p{L}\p{N}]/u.test(plain)) toks.push(...found); else plain = line;
    out.push(plain); at += plain.length + 1;
  }
  return { plain: out.join('\n'), toks };
}
export function write({ plain, toks }: Model): string {
  let s = '', last = 0;
  for (const t of placed({ plain, toks })) { if (t.sign || t.tint) continue; s += plain.slice(last, t.o) + `[${t.c}]`; last = t.o; }
  return s + plain.slice(last);
}
/** The chords as they read now, each on its word. */
export function placed({ plain, toks }: Model): Tok[] {
  return toks.filter((t) => !t.lost).map((t) => { let o = t.o; if (t.soft && !space(plain[o - 1]) ) while (!space(plain[o - 1])) o--; return { ...t, o }; }).sort((a, b) => a.o - b.o);
}
/** The same place (line, word) in the text that replaced this one. */
const sameWord = (seg: string, off: number, ins: string): number | null => {
  const before = seg.slice(0, off).split('\n'), line = before.length - 1, n = (before[line].match(/\S+(?=\s)/g) || []).length;
  const lines = ins.split('\n'); if (lines[line] === undefined) return null;
  const w = [...lines[line].matchAll(/\S+/g)][n]; if (!w) return null;
  return lines.slice(0, line).join('\n').length + (line ? 1 : 0) + w.index!;
};
/** One edit of the words (typing, a cut, a paste): the chords follow. `caret`: where it ended. */
export function change(m: Model, next: string, caret: number): Model & { caret: number } {
  const old = m.plain;
  // All of it cleared: a new text starts with no chords of the old one.
  if (!next.trim()) return { plain: next, toks: [], caret };
  let s = next.length - caret;
  if (s > old.length || old.slice(old.length - s) !== next.slice(caret)) { s = 0; while (s < Math.min(old.length, next.length) && old[old.length - 1 - s] === next[next.length - 1 - s]) s++; }
  let p = 0;
  while (p < Math.min(old.length - s, next.length - s) && old[p] === next[p]) p++;
  const end = old.length - s, ins = next.slice(p, next.length - s), cut = end > p, word = /\S/.test(ins), by = ins.length - (end - p);
  // The new word takes one chord, one sign and one colour.
  const got = { c: false, s: false, t: false };
  const toks = m.toks.map((t): Tok => {
    const kind = t.sign ? 's' : t.tint ? 't' : 'c', taken = got[kind];
    const start = space(old[t.o - 1]) && !space(old[t.o]);
    if (t.o < p) return t;
    if (t.o > end || (cut && t.o === end)) return { ...t, o: t.o + by, soft: t.soft || start };
    if (!cut) {
      if (t.lost) { if (!word || space(ins[0]) || taken) return t; got[kind] = true; return { ...t, lost: false }; }
      return space(old[t.o]) ? t : { ...t, o: t.o + by, soft: t.soft || start };
    }
    if (word) {
      if (/\s/.test(ins.trim())) { const to = sameWord(old.slice(p, end), t.o - p, ins); return to == null ? { ...t, o: p, lost: true } : { ...t, o: p + to, lost: false }; }
      if (taken || t.lost) return { ...t, o: p, lost: true };
      got[kind] = true; return { ...t, o: p };
    }
    const tail = !space(old[end]) && !/\s/.test(old.slice(t.o, end));
    return tail && !t.lost ? { ...t, o: p } : { ...t, o: p, lost: true };
  });
  // Chords typed or pasted in brackets go up onto their word.
  const r = read(next);
  if (!r.toks.length) return { plain: next, toks, caret };
  const cuts: [number, number][] = [];
  let shift = 0;
  for (const t of r.toks) { const n = t.c.length + 2; cuts.push([t.o + shift, n]); shift += n; }
  const map = (o: number) => o - cuts.reduce((a, [x, n]) => a + Math.max(0, Math.min(n, o - x)), 0);
  return { plain: r.plain, toks: [...toks.map((t) => ({ ...t, o: map(t.o) })), ...r.toks], caret: map(caret) };
}
/** A section's name on its own line, at the caret. */
export function section(plain: string, caret: number, name: string): { next: string; caret: number } {
  const a = plain.lastIndexOf('\n', caret - 1) + 1, b0 = plain.indexOf('\n', caret), b = b0 < 0 ? plain.length : b0, line = plain.slice(a, b);
  const used = [...plain.matchAll(/^# Verse(?: (\d+))?$/gm)].map((m) => Number(m[1] || 1)), head = `# ${name === 'Verse' ? `Verse ${Math.max(0, ...used) + 1}` : name}`;
  if (line.startsWith('# ')) { const next = plain.slice(0, a) + head + plain.slice(b); return { next, caret: a + head.length }; }
  const before = plain.slice(0, a), gap = before && !/\n\n$/.test(before) ? '\n' : '';
  const put = gap + head + '\n';
  return { next: before + put + plain.slice(a), caret: a + put.length };
}
