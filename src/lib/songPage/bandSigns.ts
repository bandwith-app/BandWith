import type { ChartBar, SongChart } from '@/lib/ireal';
import { parseLyrics, splitChords } from '@/lib/lyrics';
import { normalizeLyrics, parseSectionName } from '@/lib/songFormat';
import { stripVoiceMarkers } from '@/lib/voiceParts';
import { cueAt, playOut, type PlayedBar } from './play';
import { isName } from './shownWords';
import type { Model, Tok } from './words';

/** A band sign on a song with no chart: which written line (blank ones not counted), which word of it; w -1 on a section's name = the whole section. */
export interface Sign { l: number; w: number; t?: string; hold?: boolean }
/** Where a sign falls on the drawn song. `chord` -1: no chord on that word. */
export interface OnWords { line: string; word: number; chord: number; t: string }
/** A part with no words (an intro, a solo): its name and length, and what the band wrote on it. `from`: its first bar in the song. */
export interface Wait { name: string; bars: number; from: number; t: string }
export interface SignsOnWords { bars: OnWords[]; sections: Record<number, string>; before: Record<number, Wait[]> }

export const said = (b: { cue?: string; t?: string; fermata?: boolean; hold?: boolean }) => [b.cue || b.t, b.fermata || b.hold ? 'Hold' : ''].filter(Boolean).join(' · ');
/** A line of the text as counted by a sign. */
export const nth = (text: string, raw: number) => text.split('\n').slice(0, raw).filter((l) => l.trim()).length;
const sorted = (s: Sign[]) => [...s].sort((a, b) => a.l - b.l || a.w - b.w);
export const sameSigns = (a: Sign[], b: Sign[]) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
export const signAt = (s: Sign[], l: number, w: number) => s.find((x) => x.l === l && x.w === w);
export const withSign = (s: Sign[], l: number, w: number, p: Partial<Sign>): Sign[] => { const x = { l, w, ...signAt(s, l, w), ...p }, rest = s.filter((y) => !(y.l === l && y.w === w)); return x.t || x.hold ? sorted([...rest, { l, w, ...(x.t ? { t: x.t } : {}), ...(x.hold ? { hold: true } : {}) }]) : rest; };

/** In the words editor a sign is carried by its word, like a chord. */
export function signToks(plain: string, signs: Sign[]): Tok[] {
  let at = 0, l = -1; const out: Tok[] = [];
  for (const line of plain.split('\n')) {
    if (line.trim()) { l++; for (const s of signs) if (s.l === l) { const m = [...line.matchAll(/\S+/g)][Math.max(0, s.w)]; if (m) out.push({ o: at + m.index!, c: '', sign: { ...(s.t ? { t: s.t } : {}), ...(s.hold ? { hold: true } : {}) } }); } }
    at += line.length + 1;
  }
  return out;
}
export function signsOf(m: Model, toks: Tok[]): Sign[] {
  const out: Sign[] = [];
  for (const k of toks) {
    if (!k.sign) continue;
    const a = m.plain.lastIndexOf('\n', k.o - 1) + 1, b = m.plain.indexOf('\n', k.o), line = m.plain.slice(a, b < 0 ? undefined : b);
    if (!line.trim()) continue;
    const l = m.plain.slice(0, a).split('\n').filter((x) => x.trim()).length, w = isName(line) ? -1 : Math.min((line.slice(0, k.o - a).match(/\S+(?=\s)/g) || []).length, line.trim().split(/\s+/).length - 1);
    if (!signAt(out, l, w)) out.push({ l, w, ...k.sign });
  }
  return sorted(out);
}

interface Line { l: number; sec: number; at: string; words: number; starts: number[] }
/** The song's sections as drawn, each written line with its count and the words its chords start on. */
function layout(lyrics: string) {
  let l = 0;
  return parseLyrics(normalizeLyrics(lyrics)).map((s, i) => {
    const head = s.name ? l++ : -1;
    const lines: Line[] = [];
    s.lines.forEach((raw, j) => {
      if (!raw.trim()) return;
      let plain = ''; const starts: number[] = [], text = stripVoiceMarkers(raw);
      for (const p of splitChords(text) ?? [{ chord: null, text }]) { if (p.chord) starts.push(plain.length); plain += p.text; }
      const words = plain.trim() ? plain.trim().split(/\s+/).length : 0;
      if (words) lines.push({ l, sec: i, at: `${i}:${j}`, words, starts: starts.map((o) => Math.min((plain.slice(0, o).match(/\S+(?=\s)/g) || []).length, words - 1)) });
      l++;
    });
    return { name: s.name, head, lines };
  });
}
type Sec = ReturnType<typeof layout>[number];
/** Each drawn line: its count, its words and the ones its chords start on. */
export const chordStarts = (lyrics: string) => layout(lyrics).flatMap((s) => s.lines);
const kindOf = (n?: string | null) => (n ? parseSectionName(n, { letters: true }).kind : null);
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
/** The bars played on one section of the words. `echo`: borrowed from the same part elsewhere (the chart writes it once). */
interface Group { s: number; n: number; label: string | null; bars: PlayedBar[]; echo?: boolean }
const fits = (label: string | null, name: string | null) => { const k = kindOf(label), o = kindOf(name); return !!k && (k === o || (k === 'coda' && /^(outro|ending)/i.test(name ?? ''))); };
const chordsIn = (s?: Sec) => s?.lines.reduce((n, x) => n + x.starts.length, 0) ?? 0;
/** The song as played, laid on the words: in order, by name and then by kind. */
function match(chart: SongChart, secs: Sec[]) {
  const take: (Group | null)[] = secs.map(() => null), alone: [Group, number][] = [], P = playOut(chart);
  let at = 0, last = -1;
  for (let i = 0; i < P.length; ) {
    let r = 1; while (i + r < P.length && P[i + r].s === P[i].s) r++;
    const one = P[i], group = (k: number, n: number): Group => ({ s: one.s, n: P[i + k].n, label: one.label, bars: P.slice(i + k, i + k + n).flatMap((x) => x.bars) });
    // The end of the part before, written elsewhere (a coda): its words are still going.
    if (last >= 0 && (!one.label || kindOf(one.label) === 'coda') && r === 1 && take[last]!.bars.length + one.bars.length <= chordsIn(secs[last])) { take[last]!.bars.push(...one.bars); i++; continue; }
    let li = secs.findIndex((s, x) => x >= at && same(s.name, one.label));
    if (li < 0) li = secs.findIndex((s, x) => x >= at && fits(one.label, s.name));
    if (li < 0 && chart.sections.length === 1 && secs.length === 1 && !at) li = 0;
    if (li < 0) { alone.push([group(0, r), at]); i += r; continue; }
    // Played r times over q parts of the words: a repeat inside one verse, or a verse each time.
    let q = 1; while (q < r && li + q < secs.length && fits(one.label, secs[li + q].name)) q++;
    const per = r % q ? 1 : r / q;
    for (let k = 0; k < q; k++) take[li + k] = group(k * per, k === q - 1 ? r - k * per : per);
    last = li + q - 1; at = last + 1; i += r;
  }
  const covers = take.every(Boolean);
  secs.forEach((s, i) => { if (!take[i]) { const c = P.find((x) => same(x.label, s.name)); if (c) take[i] = { s: c.s, n: c.n, label: c.label, bars: c.bars, echo: true }; } });
  return { take, alone, covers };
}
/** Each bar of a section on the words. A chord a bar: on its very word. Otherwise only the line is known. */
const barSpots = (s: Sec, bars: number) => {
  const on = s.lines.flatMap((x) => x.starts.map((word, chord) => ({ l: x.l, line: x.at, word, chord })));
  if (on.length === bars) return on;
  return s.lines.length ? Array.from({ length: bars }, (_, j) => { const x = s.lines[Math.min(s.lines.length - 1, Math.floor((j / bars) * s.lines.length))]; return { l: x.l, line: x.at, word: 0, chord: -1 }; }) : [];
};

/** What is written on a bar, this time round. */
const on = (chart: SongChart, b: PlayedBar) => { const x = chart.sections[b.s].bars[b.b]; return said({ cue: cueAt(x, b.n), fermata: x.fermata }); };

/** The chart's signs on the words. */
export function signsOnWords(chart: SongChart | null | undefined, lyrics: string): SignsOnWords {
  const out: SignsOnWords = { bars: [], sections: {}, before: {} };
  if (!chart) return out;
  const secs = layout(lyrics), { take, alone } = match(chart, secs);
  secs.forEach((s, i) => {
    const c = take[i]; if (!c) return;
    const cue = cueAt(chart.sections[c.s], c.n); if (cue) out.sections[i] = cue;
    const spots = barSpots(s, c.bars.length);
    c.bars.forEach((b, j) => {
      const t = on(chart, b), hit = spots[j]; if (!t || !hit) return;
      const was = out.bars.find((x) => x.line === hit.line && x.word === hit.word); if (was) was.t += ` · ${t}`; else out.bars.push({ line: hit.line, chord: hit.chord, word: hit.word, t });
    });
  });
  // A part with no words says how long it is, between the others.
  if (secs.some((s) => s.lines.length)) for (const [c, li] of alone) (out.before[li] ??= []).push({ name: c.label ?? '', bars: c.bars.length, from: c.bars[0].i, t: [cueAt(chart.sections[c.s], c.n), ...c.bars.map((b, j) => { const t = on(chart, b); return t && `bar ${j + 1} ${t}`; })].filter(Boolean).join(', ') });
  return out;
}

/** One clock for the song: each bar played, its place on the chart, and each line of words with its bars. */
export interface Clock { bars: number; cells: { s: number; b: number; n: number }[]; harmony: string[]; lines: { at: string; bar: number; n: number; chords: number[] }[] }
export function clockOf(chart: SongChart | null | undefined, lyrics: string): Clock {
  const secs = layout(lyrics), lines: Clock['lines'] = [];
  const add = (s: Sec, bars: number, i: (j: number) => number) => barSpots(s, bars).forEach((x, j) => { let l = lines.find((y) => y.at === x.line); if (!l) lines.push(l = { at: x.line, bar: i(j), n: 0, chords: [] }); l.n++; if (x.chord >= 0) l.chords.push(i(j)); });
  if (chart) {
    const { take, covers } = match(chart, secs), P = playOut(chart).flatMap((p) => p.bars);
    if (covers || !secs.some((s) => s.lines.length)) { secs.forEach((s, i) => { const g = take[i]; if (g) add(s, g.bars.length, (j) => g.bars[j].i); }); return { bars: P.length, cells: P, harmony: P.map((b) => b.chords[0] ?? ''), lines }; }
    // The chart is shorter than the words (it writes a part once): the words lead.
    let at = 0; const cells: Clock['cells'] = [], harmony: string[] = [];
    secs.forEach((s, i) => { const g = take[i], n = g?.bars.length ?? chordsIn(s); const from = at; add(s, n, (j) => from + j); for (let j = 0; j < n; j++) { cells.push(g?.bars[j] ?? { s: -1, b: -1, n: 1 }); harmony.push(g?.bars[j].chords[0] ?? ''); } at += n; });
    return { bars: at, cells, harmony, lines };
  }
  let at = 0; const plain = !secs.some((s) => chordsIn(s));
  secs.forEach((s) => { const n = plain ? s.lines.length * 2 : chordsIn(s), from = at; add(s, n, (j) => from + j); at += n; });
  return { bars: at, cells: [], harmony: [], lines };
}
/** The song's own signs (no chart) on the words. */
export function ownOnWords(signs: Sign[], lyrics: string): SignsOnWords {
  const out: SignsOnWords = { bars: [], sections: {}, before: {} };
  layout(lyrics).forEach((s, i) => {
    const h = s.head >= 0 && signAt(signs, s.head, -1); if (h) out.sections[i] = said(h);
    for (const x of s.lines) for (const g of signs) if (g.l === x.l && g.w >= 0) { const word = Math.min(g.w, x.words - 1); out.bars.push({ line: x.at, word, chord: x.starts.indexOf(word), t: said(g) }); }
  });
  return out;
}
/**
 * The same signs on a song read as boxes of chords (no chart: songFormat.sectionProgressions, a chord
 * said twice in a row once): by section, beside its name and over the box being played on that word.
 */
export function signsOnBoxes(signs: Sign[], lyrics: string): Record<number, { head?: string; boxes: Record<number, string> }> {
  const own = ownOnWords(signs, lyrics), out: Record<number, { head?: string; boxes: Record<number, string> }> = {};
  const at = (i: number) => (out[i] ??= { boxes: {} });
  for (const [i, t] of Object.entries(own.sections)) at(Number(i)).head = t;
  if (!own.bars.length) return out;
  const secs = layout(lyrics);
  parseLyrics(normalizeLyrics(lyrics)).forEach((s, i) => {
    let last = '', box = -1;
    s.lines.forEach((line, j) => {
      const boxes = (splitChords(stripVoiceMarkers(line)) ?? []).flatMap((p) => p.chord ?? []).map((c) => { if (c !== last) { last = c; box++; } return box; });
      const starts = boxes.length ? secs[i]?.lines.find((x) => x.at === `${i}:${j}`)?.starts ?? [] : [];
      for (const b of own.bars) if (b.line === `${i}:${j}`) {
        const k = starts.filter((w) => w <= b.word).length - 1, to = boxes[Math.max(0, k)] ?? Math.max(0, box), was = at(i).boxes[to];
        at(i).boxes[to] = was ? `${was} · ${b.t}` : b.t;
      }
    });
  });
  return out;
}
/** The bar a word falls in: section, bar (-1 for a section's name) and which time it is played there; or null. */
export function barOf(chart: SongChart, lyrics: string, l: number, w: number): [number, number, number] | null {
  const secs = layout(lyrics), { take } = match(chart, secs), i = secs.findIndex((s) => s.head === l || s.lines.some((x) => x.l === l)), g = i < 0 ? null : take[i];
  if (!g) return null;
  if (secs[i].head === l) return [g.s, -1, g.n];
  let j = -1; barSpots(secs[i], g.bars.length).forEach((s, k) => { if (s.l < l || (s.l === l && (s.word <= w || j < 0))) j = k; });
  return j < 0 ? null : [g.bars[j].s, g.bars[j].b, g.bars[j].n];
}
type Cued = { cue?: string; times?: Record<number, string> };
/** The band's word on a bar or a section: every time (n 0) or one time only. */
export const withCue = <T extends Cued>(x: T, n: number, t?: string): T => {
  if (!n) return { ...x, cue: t };
  const times = { ...x.times }; if (t) times[n] = t; else delete times[n];
  return { ...x, times: Object.keys(times).length ? times : undefined };
};
/** A chart comes in: the signs go on its bars. `lost`: those with no bar to go on. */
export function toBars(chart: SongChart, lyrics: string, signs: Sign[]): { chart: SongChart; lost: number } {
  const sections = chart.sections.map((s) => ({ ...s, bars: s.bars.map((b): ChartBar => ({ ...b })) })), plays = new Map<string, number>(); let lost = 0;
  for (const p of playOut(chart)) { plays.set(`${p.s}`, Math.max(p.n, plays.get(`${p.s}`) ?? 0)); for (const b of p.bars) plays.set(`${b.s}:${b.b}`, b.n); }
  for (const g of signs) {
    const to = barOf(chart, lyrics, g.l, g.w); if (!to) { lost++; continue; }
    const [s, b, n] = to, put = <T extends Cued>(x: T, k: string, t: string): T => { const m = (plays.get(k) ?? 1) > 1 ? n : 0; return cueAt(x, m) ? x : withCue(x, m, t); };
    if (b < 0) { sections[s] = put(sections[s], `${s}`, said(g)); continue; }
    if (g.t) sections[s].bars[b] = put(sections[s].bars[b], `${s}:${b}`, g.t);
    if (g.hold) sections[s].bars[b].fermata = true;
  }
  return { chart: { ...chart, sections }, lost };
}
/** A sign of the chart on the words it is played on. `at`: the section, the bar (-1: the section itself) and the time it is written for (0: every time). */
export interface ChartSign extends Sign { at: [number, number, number] }
/** The chart's signs by word. Two bars on one line of words: both, in order. */
export function chartSigns(chart: SongChart, lyrics: string): ChartSign[] {
  const secs = layout(lyrics), { take } = match(chart, secs), out: ChartSign[] = [];
  const add = (l: number, w: number, at: ChartSign['at'], t?: string, hold?: boolean) => {
    const was = out.find((x) => x.l === l && x.w === w);
    if (!was) return void out.push({ l, w, ...(t ? { t } : {}), ...(hold ? { hold } : {}), at });
    if (t && !was.t?.split(' · ').includes(t)) was.t = was.t ? `${was.t} · ${t}` : t;
    if (hold) was.hold = true;
  };
  secs.forEach((s, i) => {
    const c = take[i]; if (!c) return;
    const cue = cueAt(chart.sections[c.s], c.n); if (cue && s.head >= 0) add(s.head, -1, [c.s, -1, chart.sections[c.s].times?.[c.n] ? c.n : 0], cue);
    const spots = barSpots(s, c.bars.length);
    c.bars.forEach((y, j) => { const x = spots[j], b = chart.sections[y.s].bars[y.b], t = cueAt(b, y.n); if (x && (t || b.fermata)) add(x.l, x.word, [y.s, y.b, b.times?.[y.n] ? y.n : 0], t, b.fermata); });
  });
  return out.sort((a, b) => a.l - b.l || a.w - b.w);
}
/** The chart goes: its signs stay on the words. */
export const fromBars = (chart: SongChart, lyrics: string): Sign[] => chartSigns(chart, lyrics).map(({ at: _, ...s }) => s);
/** How many times a bar (or a whole section, bar -1) is played in the song. */
export function timesPlayed(chart: SongChart, [s, b]: readonly [number, number]): number {
  return playOut(chart).reduce((n, p) => Math.max(n, b < 0 ? (p.s === s ? p.n : 0) : p.bars.reduce((m, x) => (x.s === s && x.b === b ? Math.max(m, x.n) : m), 0)), 0);
}
/** What is written for every time (0), or for one time only. */
export const signAtTime = (x: Cued, n: number): string | undefined => (n ? x.times?.[n] : x.cue);
