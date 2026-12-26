import type { SongChart } from '@/lib/ireal';
import { asSongChart, keepHoles } from '@/lib/ireal';
import { VOICE_TAGS, type VoiceTag } from '@/lib/voiceParts';
import { barOf, fromBars, signAt, toBars, type Sign } from './bandSigns';
import { hasSigns } from './charts';
import { hookAt, MOST_ALIKE, placeOf, rehook, type Hook } from './hooks';
import type { Ink, Inks, Tint } from './inks';

/**
 * What a band writes on a song beyond its words and its chart (songs.band_marks,
 * 333): the signs on the words, what it calls the four styles, its colors and
 * its chord shapes. An app from before 333 never names the column, so what it
 * saves leaves all of this where it is; hooks.ts finds the words again.
 *
 * On a song with a chart the signs live on its bars (chart.sections[].bars[].cue).
 * `bars` is a copy of those: a chart written over by an older app gets them back.
 */
export type SignMark = Hook & { t?: string; hold?: boolean };
export type TintMark = Hook & { c?: Ink; k?: Ink };
/** A sign on the chart: the section's name, which one with that name, the bar (-1: the whole section). */
export interface BarSign {
  s: string;
  o: number;
  b: number;
  cue?: string;
  times?: Record<number, string>;
  hold?: boolean;
}
export type StyleNames = Partial<Record<VoiceTag, string>>;
export interface BandMarks {
  signs?: SignMark[];
  bars?: BarSign[];
  names?: StyleNames;
  inks?: Inks;
  tints?: TintMark[];
  shapes?: Record<string, string>;
  showShapes?: boolean;
}

/** The longest name of a style. */
export const STYLE_NAME_MAX = 18;
/** The band's own words on a sign. */
export const SIGN_MAX = 20;
/** As many as a song can hold: past it the column would refuse the whole save. */
const MOST = 400;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const words = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MOST_ALIKE) : []);
const hookOf = (o: Record<string, unknown>): Hook | null =>
  typeof o.a === 'string' ? { a: o.a, ...(typeof o.w === 'string' ? { w: o.w } : {}), ...(Number.isInteger(o.l) ? { l: o.l as number } : {}), ...(strings(o.o).length ? { o: strings(o.o) } : {}) } : null;
const listOf = <T>(v: unknown, one: (o: Record<string, unknown>) => T | null): T[] =>
  Array.isArray(v) ? v.filter(isObj).map(one).filter((x): x is T => !!x).slice(0, MOST) : [];
const timesOf = (v: unknown): Record<number, string> | undefined => {
  if (!isObj(v)) return undefined;
  const all = Object.entries(v).flatMap(([n, t]) => (/^\d{1,2}$/.test(n) && words(t, 60) ? [[n, words(t, 60)!]] : []));
  return all.length ? Object.fromEntries(all) : undefined;
};
const KNOWN = new Set(['signs', 'bars', 'names', 'inks', 'tints', 'shapes', 'showShapes']);

/** Nothing in it: null, as a song nobody wrote on. */
export function tidy(m: BandMarks): BandMarks | null {
  const out = Object.fromEntries(
    Object.entries(m).filter(([, v]) => v !== undefined && v !== null && v !== false && !(Array.isArray(v) && !v.length) && !(isObj(v) && !Object.values(v).some((x) => x !== undefined))),
  ) as BandMarks;
  return Object.keys(out).length ? out : null;
}

/** The column as read, whatever wrote it. What a later app adds is kept, not understood. */
export function asBandMarks(v: unknown): BandMarks | null {
  if (!isObj(v)) return null;
  const names = isObj(v.names) ? Object.fromEntries(VOICE_TAGS.flatMap((k) => (words((v.names as Record<string, unknown>)[k], STYLE_NAME_MAX) ? [[k, words((v.names as Record<string, unknown>)[k], STYLE_NAME_MAX)]] : []))) : undefined;
  const inks = isObj(v.inks) ? Object.fromEntries(Object.entries(v.inks).filter(([k, x]) => typeof x === 'string' && (k === 'chords' || (VOICE_TAGS as readonly string[]).includes(k)))) : undefined;
  return tidy({
    ...Object.fromEntries(Object.entries(v).filter(([k]) => !KNOWN.has(k))),
    signs: listOf(v.signs, (o) => {
      const at = hookOf(o);
      const t = words(o.t, 60);
      return at && (t || o.hold === true) ? { ...at, ...(t ? { t } : {}), ...(o.hold === true ? { hold: true } : {}) } : null;
    }),
    bars: listOf(v.bars, (o) => {
      const cue = words(o.cue, 60);
      const times = timesOf(o.times);
      if (typeof o.s !== 'string' || !Number.isInteger(o.o) || !Number.isInteger(o.b) || (!cue && !times && o.hold !== true)) return null;
      return { s: o.s, o: o.o as number, b: o.b as number, ...(cue ? { cue } : {}), ...(times ? { times } : {}), ...(o.hold === true ? { hold: true } : {}) };
    }),
    names,
    inks,
    tints: listOf(v.tints, (o) => {
      const at = hookOf(o);
      return at && (typeof o.c === 'string' || typeof o.k === 'string') ? ({ ...at, ...(typeof o.c === 'string' ? { c: o.c } : {}), ...(typeof o.k === 'string' ? { k: o.k } : {}) } as TintMark) : null;
    }),
    shapes: isObj(v.shapes) ? (Object.fromEntries(Object.entries(v.shapes).filter(([, x]) => typeof x === 'string').slice(0, MOST)) as Record<string, string>) : undefined,
    showShapes: v.showShapes === true,
  } as BandMarks);
}

// ── On the words ───────────────────────────────────────────────────────────

/** Two signs brought to one word: a hold and a word go together, the same twice is one; else there is no room. */
function together(a: SignMark, b: SignMark): SignMark | null {
  if ((a.t ?? '') === (b.t ?? '')) return { ...a, ...(a.hold || b.hold ? { hold: true } : {}) };
  if (a.t && b.t) return null;
  return { ...a, t: a.t ?? b.t, ...(a.hold || b.hold ? { hold: true } : {}) };
}

/** The signs on their words now, as line and word. `lost`: their word isn't in the song. */
export function signsNow(marks: BandMarks | null | undefined, lyrics: string | null | undefined): { signs: Sign[]; lost: SignMark[] } {
  const { on, lost } = rehook(marks?.signs ?? [], lyrics);
  const at = new Map<string, SignMark>();
  const out = [...lost];
  for (const m of on) {
    const was = at.get(m.a);
    const both = was ? together(was, m) : m;
    if (both) at.set(m.a, both);
    else out.push(m);
  }
  const signs = [...at.values()].map((m) => ({ ...placeOf(m), ...(m.t ? { t: m.t } : {}), ...(m.hold ? { hold: true } : {}) }));
  return { signs: signs.sort((a, b) => a.l - b.l || a.w - b.w), lost: out };
}
export function tintsNow(marks: BandMarks | null | undefined, lyrics: string | null | undefined): { tints: Tint[]; lost: TintMark[] } {
  const { on, lost } = rehook(marks?.tints ?? [], lyrics);
  const at = new Map(on.map((m) => [m.a, m]));
  return { tints: [...at.values()].map((m) => ({ ...placeOf(m), ...(m.c ? { c: m.c } : {}), ...(m.k ? { k: m.k } : {}) })).sort((a, b) => a.l - b.l || a.w - b.w), lost };
}

const hooked = <T extends { l: number; w: number }>(all: T[], lyrics: string) =>
  all.flatMap(({ l, w, ...rest }) => {
    const h = hookAt(lyrics, l, w);
    return h ? [{ ...h, ...rest }] : [];
  });

/** The signs as they are now on these words, and the ones whose word is gone (kept, for the admin to decide). */
export const withSigns = (marks: BandMarks | null, lyrics: string, signs: Sign[], lost: SignMark[] = []): BandMarks | null => tidy({ ...marks, signs: [...(hooked(signs, lyrics) as SignMark[]), ...lost] });
export const withTints = (marks: BandMarks | null, lyrics: string, tints: Tint[], lost: TintMark[] = []): BandMarks | null => tidy({ ...marks, tints: [...(hooked(tints, lyrics) as TintMark[]), ...lost] });

// ── On the chart ───────────────────────────────────────────────────────────

const labelOf = (s: SongChart['sections'][number]) => (s.label ?? '').trim().toLowerCase();

/** The chart's own signs, each with a place that outlives the chart. `holds`: its fermatas too, which are also the chart's own notation. */
export function barsOf(chart: SongChart | null | undefined, holds = false): BarSign[] {
  const seen = new Map<string, number>();
  return (chart?.sections ?? []).flatMap((s) => {
    const name = labelOf(s);
    const o = seen.get(name) ?? 0;
    seen.set(name, o + 1);
    const one = (x: { cue?: string; times?: Record<number, string>; fermata?: boolean }, b: number): BarSign[] =>
      x.cue || x.times || (holds && x.fermata) ? [{ s: name, o, b, ...(x.cue ? { cue: x.cue } : {}), ...(x.times ? { times: x.times } : {}), ...(x.fermata ? { hold: true } : {}) }] : [];
    return [...one(s, -1), ...s.bars.flatMap((b, i) => one(b, i))];
  });
}

/**
 * A chart was accepted: the copy of its signs follows it (333's
 * bw_keep_bar_marks). `all`: that chart says it all, so none on it is none; if
 * not, it may come from an app that drops them, and the copy stays.
 */
export function keepBars(marks: BandMarks | null, chart: SongChart | null, all: boolean): BandMarks | null {
  const bars = barsOf(chart);
  return !chart || (!bars.length && !all) ? marks : tidy({ ...marks, bars });
}

/** Signs put back on a chart that has none of them. `lost`: no such section, or not as many bars. */
export function onBars(chart: SongChart, all: BarSign[]): { chart: SongChart; lost: BarSign[] } {
  const seen = new Map<string, number>();
  const at = chart.sections.map((s) => {
    const name = labelOf(s);
    const o = seen.get(name) ?? 0;
    seen.set(name, o + 1);
    return `${name}|${o}`;
  });
  const lost: BarSign[] = [];
  const sections = chart.sections.map((s) => ({ ...s, bars: [...s.bars] }));
  for (const x of all) {
    const i = at.indexOf(`${x.s}|${x.o}`);
    const s = sections[i];
    const said = { ...(x.cue ? { cue: x.cue } : {}), ...(x.times ? { times: x.times } : {}) };
    if (!s || (x.b >= 0 && !s.bars[x.b])) lost.push(x);
    else if (x.b < 0) sections[i] = { ...s, ...said };
    else s.bars[x.b] = { ...s.bars[x.b], ...said, ...(x.hold ? { fermata: true } : {}) };
  }
  return { chart: { ...chart, sections }, lost };
}

/** A sign of the chart with no bar to go on: nowhere, in words the admin can read. */
const astray = (x: BarSign): SignMark => ({ a: '', w: [x.s, x.b >= 0 ? String(x.b + 1) : ''].filter(Boolean).join(' · '), t: [x.cue, ...Object.values(x.times ?? {})].filter(Boolean).join(' · ') || undefined, ...(x.hold ? { hold: true } : {}) });

/** The song's chart and marks as the app works with them: a chart an older app wrote over has its signs again. */
export function openMarks(song: { chord_chart?: unknown; band_marks?: unknown }): { chart: SongChart | null; marks: BandMarks | null } {
  const chart = asSongChart(song.chord_chart);
  const marks = asBandMarks(song.band_marks);
  if (!marks?.bars || hasSigns(chart)) return { chart, marks };
  const { bars, ...rest } = marks;
  if (!chart) return { chart, marks: tidy({ ...rest, signs: [...(rest.signs ?? []), ...bars.map(astray)] }) };
  const back = onBars(chart, bars);
  return { chart: keepHoles(chart, back.chart), marks: tidy({ ...marks, signs: [...(marks.signs ?? []), ...back.lost.map(astray)] }) };
}

/**
 * The song's chart changed (added, replaced, taken away): the signs go with it.
 * On a chart they sit on its bars; with none, on the words. `lost`: how many
 * have no bar in the new one; they stay on their words when they have some.
 */
export function moveChart(marks: BandMarks | null, lyrics: string, from: SongChart | null, to: SongChart | null): { chart: SongChart | null; marks: BandMarks | null; lost: number } {
  const own = signsNow(marks, lyrics);
  // What was on the bars, on the words they are played on.
  const onWords = (chart: SongChart | null): Sign[] => (chart ? fromBars(chart, lyrics) : []);
  const add = (all: Sign[], more: Sign[]) => [...all, ...more.filter((x) => !signAt(all, x.l, x.w))];
  if (!to) return { chart: null, marks: withSigns(marks, lyrics, add(onWords(from), own.signs), own.lost), lost: 0 };
  let chart = to;
  let left = own.signs;
  let gone = 0;
  const was = barsOf(from, true);
  if (was.length && !hasSigns(to)) {
    const back = onBars(to, was);
    chart = back.chart;
    const bare = { ...from!, sections: from!.sections.map((s) => ({ ...s, cue: undefined, times: undefined, bars: s.bars.map((b) => ({ ...b, cue: undefined, times: undefined, fermata: undefined })) })) };
    for (const x of back.lost) {
      const kept = onWords(onBars(bare, [x]).chart);
      if (kept.length) left = add(left, kept);
      else gone++;
    }
  }
  const fit = left.filter((g) => barOf(chart, lyrics, g.l, g.w));
  const rest = left.filter((g) => !fit.includes(g));
  if (fit.length) chart = toBars(chart, lyrics, fit).chart;
  return { chart, marks: withSigns(marks, lyrics, rest, own.lost), lost: rest.length + gone };
}

// ── Saving and merging ─────────────────────────────────────────────────────

/** The column takes 64 KB, spaces included. Past this the lines that read alike aren't kept: the signs come first. */
const FULL = 48_000;

/** The marks as they are stored with these words and this chart. Done twice, it changes nothing. */
export function marksToStore(marks: BandMarks | null, lyrics: string, chart: SongChart | null): BandMarks | null {
  const again = <M extends Hook>(all: M[] | undefined): M[] | undefined => {
    if (!all?.length) return undefined;
    // In their order, the lost ones where they were.
    const r = rehook(all, lyrics);
    const lost = new Set(r.lost);
    let i = 0;
    return all.map((m) => (lost.has(m) ? m : r.on[i++]));
  };
  const out = tidy({ ...marks, signs: again(marks?.signs), tints: again(marks?.tints), bars: barsOf(chart) });
  if (!out || new TextEncoder().encode(JSON.stringify(out)).length <= FULL) return out;
  const less = <M extends Hook>(all: M[] | undefined) => all?.map(({ o: _o, ...m }) => m as M);
  return tidy({ ...out, signs: less(out.signs), tints: less(out.tints) });
}

const stable = (v: unknown): string => JSON.stringify(v ?? null, (_k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
export const sameMarks = (a: BandMarks | null | undefined, b: BandMarks | null | undefined): boolean => stable(a && tidy(a)) === stable(b && tidy(b));

/** Without what only helps to find its word again: lines moved, or another one corrected, are no change of it. */
const bare = (x: Hook) => ({ ...x, l: undefined, w: undefined, o: undefined });
/**
 * Two people wrote on the same song: each sign, color, name and shape on its
 * own, like the song's fields. `clash`: the same one, changed two ways (`mine`
 * is what is given back).
 */
export function mergeMarks(base: BandMarks | null, mine: BandMarks | null, theirs: BandMarks | null): { marks: BandMarks | null; clash: boolean } {
  let clash = false;
  const pick = (b: unknown, m: unknown, t: unknown, say: (x: unknown) => string = stable): unknown => {
    if (say(m) === say(b)) return t;
    if (say(t) !== say(b) && say(t) !== say(m)) clash = true;
    return m;
  };
  const byKey = (b: Record<string, unknown> = {}, m: Record<string, unknown> = {}, t: Record<string, unknown> = {}, say?: (x: unknown) => string) => {
    const out = Object.fromEntries([...new Set([...Object.keys(t), ...Object.keys(m), ...Object.keys(b)])].map((k) => [k, pick(b[k], m[k], t[k], say)] as const).filter(([, v]) => v !== undefined));
    return Object.keys(out).length ? out : undefined;
  };
  const list = <M extends Hook>(b: M[] = [], m: M[] = [], t: M[] = []): M[] => {
    // Two that lost their word may share an anchor: each is its own.
    const keyed = (all: M[]) => {
      const n = new Map<string, number>();
      return Object.fromEntries(all.map((x) => [`${x.a}#${n.set(x.a, (n.get(x.a) ?? -1) + 1).get(x.a)}`, x]));
    };
    return Object.values(byKey(keyed(b), keyed(m), keyed(t), (x) => stable(x && bare(x as M))) ?? {}) as M[];
  };
  const rest = (x: BandMarks | null) => Object.fromEntries(Object.entries(x ?? {}).filter(([k]) => !['signs', 'tints', 'names', 'inks', 'shapes', 'bars'].includes(k)));
  const marks = tidy({
    ...byKey(rest(base), rest(mine), rest(theirs)),
    signs: list(base?.signs, mine?.signs, theirs?.signs),
    tints: list(base?.tints, mine?.tints, theirs?.tints),
    names: byKey(base?.names, mine?.names, theirs?.names) as StyleNames | undefined,
    inks: byKey(base?.inks, mine?.inks, theirs?.inks) as Inks | undefined,
    shapes: byKey(base?.shapes, mine?.shapes, theirs?.shapes) as Record<string, string> | undefined,
    // The chart's own: written again from the chart that is saved.
    bars: mine?.bars ?? theirs?.bars,
  });
  return { marks, clash };
}

// ── "Take their changes" in My songs ───────────────────────────────────────

/** All that is said, to compare: each sign and color by its word, without what helps to find it. `sameWords`: any other place is a move; if not, capitals and punctuation don't count. */
const allSaid = (m: BandMarks | null, sameWords: boolean): string => {
  const list = (all: Hook[] = []) => all.map((x) => stable({ ...bare(x), a: sameWords ? x.a : x.a.toLowerCase().replace(/[^\p{L}\p{N}|-]+/gu, '') })).sort();
  return stable({ ...tidy({ ...m, bars: undefined }), signs: list(m?.signs), tints: list(m?.tints) });
};
/** Did I touch the signs of my version of a band's song? In doubt (the very line a sign is on was rewritten), yes. `sameWords`: its words are still the ones I took. */
export const touchedMarks = (base: BandMarks | null, mine: BandMarks | null, sameWords: boolean): boolean => allSaid(base, sameWords) !== allSaid(mine, sameWords);
/**
 * My version takes the band's words: signs I never touched are the band's,
 * whole; once I touched one, all of mine stay and nothing is added. As 333's
 * bw_take_band_marks: one list of cases runs in both
 * (supabase/tests/fixtures/marks-take.json). Not the chart's own (`bars`): they
 * go with the chart.
 */
export const takeMarks = (base: BandMarks | null, mine: BandMarks | null, band: BandMarks | null, sameWords: boolean): BandMarks | null => tidy({ ...(touchedMarks(base, mine, sameWords) ? mine : band), bars: undefined });

/** Is anything of the band's on the song, besides the styles in its words. */
export const hasMarks = (song: { chart?: SongChart | null; marks?: BandMarks | null }): boolean =>
  hasSigns(song.chart) || !!song.marks?.signs?.length || !!song.marks?.tints?.length || !!song.marks?.inks || !!song.marks?.showShapes;
