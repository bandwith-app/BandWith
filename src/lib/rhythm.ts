import { toXml, type Phrase, type Staff } from './phrase';

/**
 * A rhythm over a chord, inside its bar: figures without a pitch, from the
 * first beat. It is a hint, so it doesn't have to fill the bar.
 *
 * Kept as text: "4. 8 2", 1 whole to 16 sixteenth. After the number: "." dotted,
 * "t" one of a triplet, "r" rest, "~" tied to the next.
 */
export interface Hit { n: 1 | 2 | 4 | 8 | 16; dot?: boolean; tri?: boolean; rest?: boolean; tie?: boolean }
export const FIGURES = [1, 2, 4, 8, 16] as const;
export const readRhythm = (x?: string): Hit[] => (x ?? '').split(/\s+/).flatMap((w) => { const m = w.match(/^(16|1|2|4|8)([.t]?)(r?)(~?)$/); return m ? [{ n: Number(m[1]) as Hit['n'], ...(m[2] === '.' ? { dot: true } : m[2] ? { tri: true } : {}), ...(m[3] ? { rest: true } : {}), ...(m[4] && !m[3] ? { tie: true } : {}) }] : []; });
export const writeRhythm = (l: Hit[]): string | undefined => l.map((h) => `${h.n}${h.dot ? '.' : h.tri ? 't' : ''}${h.rest ? 'r' : ''}${h.tie && !h.rest ? '~' : ''}`).join(' ') || undefined;
/** In ticks, 12 to the quarter. */
export const hitLen = (h: Hit) => { const l = 48 / h.n; return h.dot ? l * 1.5 : h.tri ? (l * 2) / 3 : l; };
export const rhythmLen = (l: Hit[]) => l.reduce((n, h) => n + hitLen(h), 0);
const NAME = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: 'sixteenth' };
/** For a screen reader: "dotted quarter, eighth, half". `t`: in the reader's language. */
export const sayRhythm = (l: Hit[], t: (s: string, vars?: Record<string, string>) => string = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? '')) => l.map((h) => {
  let x = t(NAME[h.n], { context: 'note' });
  if (h.dot) x = t('dotted {note}', { note: x });
  if (h.tri) x = t('{note} triplet', { note: x });
  if (h.rest) x = t('{note} rest', { note: x });
  return h.tie ? t('{note} tied', { note: x }) : x;
}).join(', ');

/* Drawing: where each figure stands, in px at its own size. */
export interface Drawn { x: number; t: number; h: Hit; /** Joined to the next by one beam, or two. */ beam: number; /** Has a beam on some side: no flag. */ joined: boolean; hook?: number }
export function layRhythm(l: Hit[], beat = 12): { at: Drawn[]; width: number; triplets: [number, number][] } {
  const at: Drawn[] = []; let x = 4, t = 0;
  for (const h of l) { at.push({ x, t, h, beam: 0, joined: false }); x += ({ 1: 18, 2: 16, 4: 14, 8: 11, 16: 9 } as const)[h.n] + (h.dot ? 4 : 0); t += hitLen(h); }
  at.forEach((a, i) => { const b = at[i + 1]; if (b && a.h.n >= 8 && b.h.n >= 8 && !a.h.rest && !b.h.rest && Math.floor((a.t + 1e-6) / beat) === Math.floor((b.t + 1e-6) / beat)) { a.beam = a.h.n === 16 && b.h.n === 16 ? 2 : 1; a.joined = b.joined = true; } });
  at.forEach((a, i) => { if (a.h.n === 16 && a.joined && a.beam < 2 && at[i - 1]?.beam !== 2) a.hook = a.beam ? 1 : -1; });
  const triplets: [number, number][] = []; for (let i = 0; i < l.length; ) { if (!l[i].tri) { i++; continue; } let j = i, n = 0; while (j < l.length && l[j].tri && n < (48 / l[i].n) * 2) n += hitLen(l[j++]); triplets.push([at[i].x, at[j - 1].x]); i = j; }
  return { at, width: x + 1, triplets };
}
/** More than a quarter of a phone's row can show. */
export const tooDense = (l: Hit[]) => layRhythm(l).width > 128;
/** The same rhythm on a staff of its own. */
export function asPhrase(l: Hit[], staff: Staff): Phrase {
  const notes: { t: number; len: number; p: number }[] = []; let t = 0, tied = false;
  for (const h of l) { const len = hitLen(h); if (!h.rest) { const was = notes[notes.length - 1]; if (tied && was && !h.tri) was.len += len; else notes.push({ t, len, p: 30 }); } tied = !!h.tie && !h.tri; t += len; }
  const s: Staff = { ...staff, bars: 1, clef: 'drums' }; return { xml: toXml(notes, s, 'Rhythm'), bars: 1, name: 'Rhythm' };
}
