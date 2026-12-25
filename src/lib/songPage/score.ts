import { chordLabel, type ChartBar, type SongChart } from '@/lib/ireal';
import { KIND, musicXmlForm } from '@/lib/musicxml';
import { partXml, scoreParts, type ScorePart } from '@/lib/score/parts';
import { withCue } from './bandSigns';
import { cellOf, cueAt, cuesOf, hasMark, marksOf, playOut, timesPlayed, writtenOut } from './play';

/**
 * The score on the song's own structure. The notes are the file's; the
 * repeats, the chords, the sections and the band's signs are the chart's, so
 * changing them once changes them for who reads words, chords, chart or notes.
 * The two are laid one on the other bar by bar as they are PLAYED: how each
 * is written (repeats, endings, in full) doesn't matter.
 */
export interface Linked { base: SongChart; measures: number[]; parts: ScorePart[]; follows: boolean; bars: number }
const flat = (c: SongChart) => playOut(c).flatMap((p) => p.bars);
const cache = new Map<string, { form: ReturnType<typeof musicXmlForm>; parts: ScorePart[] } | null>();
const readXml = (xml: string) => {
  if (!cache.has(xml)) { try { cache.set(xml, { form: musicXmlForm(xml), parts: scoreParts(xml) }); } catch { cache.set(xml, null); } }
  return cache.get(xml)!;
};
/** A song with a score and nothing else runs on the score's own bars. */
export const formOf = (xml?: string): SongChart | null => (xml ? (readXml(xml)?.form.chart ?? null) : null);
export const partsOf = (xml?: string): ScorePart[] => (xml ? (readXml(xml)?.parts ?? []) : []);

/** `bars`: how many the song plays. Null: not a score that can be read. */
export function link(xml: string, own: SongChart | null | undefined, bars: number): Linked | null {
  const f = readXml(xml); if (!f) return null;
  const { form, parts } = f, chart = form.chart, F = flat(chart), P = own ? flat(own) : null, out = { measures: form.measures, parts, bars: F.length };
  if (!own || !P) return { ...out, base: chart, follows: F.length === bars };
  if (P.length !== F.length) return { ...out, base: chart, follows: false };
  if (`${own.sections.map((s) => s.bars.length)}` === `${chart.sections.map((s) => s.bars.length)}` && P.every((b, i) => cellOf(b) === cellOf(F[i]))) return { ...out, base: own, follows: true };
  // Written another way: the score keeps its own repeats, with the song's chords and signs on them.
  const base: SongChart = { ...chart, sections: chart.sections.map((s) => ({ ...s, bars: s.bars.map((b) => ({ ...b })) })) }, times = timesPlayed(chart);
  const put = <T extends { cue?: string; times?: Record<number, string> }>(x: T, k: string, n: number, t: string): T => (t ? withCue(x, (times.get(k) ?? 1) > 1 ? n : 0, t) : x);
  F.forEach((f, i) => {
    const p = P[i], from = own.sections[p.s].bars[p.b], bs = base.sections[f.s].bars;
    if (f.n === 1) bs[f.b] = { ...bs[f.b], chords: p.chords, fermata: from.fermata || bs[f.b].fermata };
    bs[f.b] = put(bs[f.b], `${f.s}:${f.b}`, f.n, cueAt(from, p.n));
  });
  playOut(own).forEach((p) => { const f = F[p.bars[0].i]; if (f.b === 0) base.sections[f.s] = put(base.sections[f.s], `${f.s}`, f.n, cueAt(own.sections[p.s], p.n)); });
  return { ...out, base, follows: true };
}

/** What stands over a bar: drawn by the app, not by the engraver, with the chart's own icons and labels. */
export interface Over { label?: string; symbols: ('segno' | 'coda')[]; /** One a line. */ cues: string[]; end: string[]; toCoda?: boolean }
export interface Sheet { xml: string; cells: string[]; over: Map<number, Over> }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const alter = (a: string) => (a ? (a === 'b' ? -1 : 1) : 0);
const QUALITY = new Map([...KIND].reverse().map(([k, q]) => [q, k]));
function harmony(tok: string): string {
  const m = tok.match(/^([A-G])([b#]?)(.*?)(?:\/([A-G])([b#]?))?$/);
  if (!m) return tok === 'N.C.' ? '<harmony><root><root-step>C</root-step></root><kind text="N.C.">none</kind></harmony>' : '';
  const [, r, a, q, br, ba] = m, kind = QUALITY.get(q);
  return `<harmony><root><root-step>${r}</root-step>${a ? `<root-alter>${alter(a)}</root-alter>` : ''}</root>${kind ? `<kind>${kind}</kind>` : `<kind text="${esc(chordLabel(`C${q}`).slice(1))}">other</kind>`}${br ? `<bass><bass-step>${br}</bass-step>${ba ? `<bass-alter>${alter(ba)}</bass-alter>` : ''}</bass>` : ''}</harmony>`;
}
const MEASURE = /<measure(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/measure\s*>)/g, NOTE = /<note[\s>][\s\S]*?<\/note\s*>/g;
/** What the chart says better: it goes, the rest (dynamics, tempo) stays. */
const strip = (m: string) => m.replace(/<harmony[\s>][\s\S]*?<\/harmony\s*>|<barline[\s>][\s\S]*?<\/barline\s*>|<print(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/print\s*>)/g, '')
  .replace(/<direction(?:\s[^>]*)?>[\s\S]*?<\/direction\s*>/g, (d) => (/<(?:rehearsal|segno|coda)[\s/>]|<words[^>]*>\s*(?:d\.? ?[cs]\.?|da capo|dal segno|fine|to coda)/i.test(d) ? '' : d));

const bracket = (bs: ChartBar[], i: number) => {
  let s = i; while (s > 0 && !bs[s].ending && !bs[s - 1].repeatEnd && !bs[s - 1].final) s--;
  const n = bs[s].ending; if (!n) return null;
  const closed = !!bs[i].repeatEnd || !!bs[i].final;
  return { n, first: s === i, last: closed || i === bs.length - 1 || !!bs[i + 1].ending || !!bs[i + 1].repeatStart || (n > 1 && !bs[i + 1].ending && i - s >= 1), closed };
};

/** One part, dressed for one reader. `full`: every bar in playing order. `room`: the filler that holds a row of signs its place. */
export function dress(xml: string, l: Linked, part: string, o: { full: boolean; signs: boolean; room: (px: number) => string }): Sheet | null {
  const src = partXml(xml, part); if (!src) return null;
  const { base } = l, body = src.match(/<part\s[\s\S]*?<\/part\s*>/)![0], all = body.match(MEASURE) ?? [], pitched = /<pitch>/.test(body);
  const starts = base.sections.map((_, i) => base.sections.slice(0, i).reduce((n, s) => n + s.bars.length, 0));
  const shown = o.full ? writtenOut(base) : { chart: base, cells: base.sections.map((s, i) => s.bars.map((_, j) => `${i}:${j}`)) };
  const P = o.full ? flat(base) : null, times = timesPlayed(base), bs = shown.chart.sections.flatMap((s) => s.bars), cells = shown.cells.flat();
  const codas = bs.flatMap((b, i) => (b.coda ? [i] : [])), over = new Map<number, Over>(), out: string[] = [];
  let was = '';
  const silent = new Set<number>();
  shown.chart.sections.forEach((s, si) => s.bars.forEach((b, bi) => {
    const i = out.length, p = P?.[i], m = l.measures[p ? starts[p.s] + p.b : i]; let x = strip(all[m] ?? '');
    const inner = x.replace(/^<measure[^>]*>|<\/measure\s*>$/g, '');
    let attrs = (inner.match(/<attributes[\s>][\s\S]*?<\/attributes\s*>/g) ?? []).join(''), rest = inner.replace(/<attributes[\s>][\s\S]*?<\/attributes\s*>/g, '');
    if (!i && m !== l.measures[0] && !attrs) attrs = strip(all[l.measures[0]]).match(/<attributes[\s>][\s\S]*?<\/attributes\s*>/)?.[0] ?? '';
    if (i && o.full && m === l.measures[0]) attrs = '';
    // The words of this time round only; written short, each verse's line starts with its number.
    if (p) rest = verse(rest, p.n);
    const plays = o.full ? 1 : times.get(`${si}:${bi}`) ?? 1;
    // Chords: not for drums, and not again while they stay the same.
    const now = b.chords.join(' '), same = now === '%' || (now === was && bi > 0); if (now !== '%') was = now;
    // Resting, a player counts bars: the engraver makes one long rest of them.
    const rests = !/<(?:pitch|unpitched)>/.test(rest);
    if (rests) was = '';
    if (pitched && !same && !rests) rest = withChords(rest, b.chords);
    const ends = marksOf(b), end = ends.filter((t) => /^(d[cs]|fine|repeat-times|comment)/.test(t.id)).map((t) => (t.id === 'repeat-times' ? `${t.n}×` : t.text ?? ROAD[t.id] ?? '')).filter(Boolean);
    const leaves = (codas.includes(i) && codas.indexOf(i) < codas.length - 1) || hasMark(b, /^to-coda$/);
    const v: Over = { label: bi ? undefined : s.label ?? undefined, symbols: [...(b.segno ? ['segno' as const] : []), ...(b.coda && !leaves ? ['coda' as const] : [])], cues: o.signs ? [...(bi ? [] : cuesOf(s, o.full ? 1 : times.get(`${si}`) ?? 1)), ...cuesOf(b, plays)] : [], end, toCoda: leaves || undefined };
    let head: string[] = [], tail: string[] = [];
    if (v.label || v.symbols.length || v.cues.length) head = Array.from({ length: Math.max(1, v.cues.length) }, (_, k) => row(i, 'a', o.room(cueWide(v.cues[k]) + (k ? 0 : wide(v)))));
    if (v.end.length || v.toCoda) tail = [row(i, 'z', o.room(24))];
    if (head.length || tail.length) over.set(i, v);
    const e = bracket(bs, i), left = (b.repeatStart ? '<bar-style>heavy-light</bar-style>' : '') + (e?.first ? `<ending number="${e.n}" type="start">${e.n}.</ending>` : '') + (b.repeatStart ? '<repeat direction="forward"/>' : '');
    const last = b.final || i === bs.length - 1, right = (b.repeatEnd || last ? '<bar-style>light-heavy</bar-style>' : b.doubleEnd ? '<bar-style>light-light</bar-style>' : '') + (e?.last ? `<ending number="${e.n}" type="${e.closed ? 'stop' : 'discontinue'}"/>` : '') + (b.repeatEnd ? '<repeat direction="backward"/>' : '');
    // A long rest is one sign with its count, from the first bar of it.
    if (rests) silent.add(i);
    out.push(`<measure number="${i + 1}">${left && `<barline location="left">${left}</barline>`}${attrs}${room(head)}${b.fermata && o.signs ? hold(beforeLast(rest, room(tail))) : beforeLast(rest, room(tail))}${right && `<barline location="right">${right}</barline>`}</measure>`);
  }));
  for (let i = 0; i < out.length; i++) {
    if (!silent.has(i)) continue;
    let n = 1; while (silent.has(i + n) && !over.has(i + n) && !/<barline/.test(out[i + n - 1].split('</attributes>').pop()!)) n++;
    if (n > 1) { const rest = `<attributes><measure-style><multiple-rest>${n}</multiple-rest></measure-style></attributes>`; out[i] = /<\/attributes>/.test(out[i]) ? out[i].replace('</attributes>', '</attributes>' + rest) : out[i].replace(/^<measure[^>]*>(?:<barline location="left">[\s\S]*?<\/barline>)?/, (x) => x + rest); }
    i += n - 1;
  }
  const open = body.match(/^<part\s[^>]*>/)![0];
  return { xml: src.replace(body, () => `${open}${numbered(out.join(''), o.full)}</part>`), cells, over };
}
const ROAD: Record<string, string> = { fine: 'Fine', dc: 'D.C.', ds: 'D.S.', 'dc-al-coda': 'D.C. al Coda', 'dc-al-fine': 'D.C. al Fine', 'ds-al-coda': 'D.S. al Coda', 'ds-al-fine': 'D.S. al Fine' };
/** How wide the row of signs over a bar is, in px at the page's own size. */
const wide = (v: Over) => (v.label ? v.label.length * 7.6 + 8 : 0) + v.symbols.length * 28;
const cueWide = (c?: string) => (c ? c.length * 6.8 + 12 : 0);
const row = (i: number, at: 'a' | 'z', filler: string) => `${ROOM}${i}${at}${filler}`;
const room = (rows: string[]) => (rows.length ? `<direction placement="above"><direction-type><words>${rows.join('\n')}</words></direction-type></direction>` : '');
export const ROOM = '\u2063';
const timeOf = (n: string) => (/<chord\s*\/>|<grace/.test(n) ? 0 : Number(n.match(/<duration>(\d+)/)?.[1] ?? 0));
/** The marks that close a bar wait for its last note. */
const beforeLast = (rest: string, tail: string) => { if (!tail) return rest; const ns = [...rest.matchAll(NOTE)].filter((n) => !/<chord\s*\/>/.test(n[0])), at = ns[ns.length - 1]?.index ?? 0; return rest.slice(0, at) + tail + rest.slice(at); };
const hold = (rest: string) => { const ns = [...rest.matchAll(NOTE)], n = ns[ns.length - 1]; return !n || /<fermata/.test(rest) ? rest : rest.slice(0, n.index!) + n[0].replace(/<lyric|<\/note/, (t) => `<notations><fermata type="upright"/></notations>${t}`) + rest.slice(n.index! + n[0].length); };
/** Each chord at its share of the bar: on the note that sounds there, or the next one. */
function withChords(rest: string, chords: string[]): string {
  const voice = rest.search(/<backup/), ns = [...rest.slice(0, voice < 0 ? undefined : voice).matchAll(NOTE)].filter((n) => !/<chord\s*\/>/.test(n[0])), total = ns.reduce((n, x) => n + timeOf(x[0]), 0);
  if (!ns.length) return rest;
  const at: [number, string][] = []; let t = 0, k = 0;
  for (const n of ns) { let h = ''; while (k < chords.length && (k * total) / chords.length <= t + 1e-6) h += harmony(chords[k++]); if (h) at.push([n.index!, h]); t += timeOf(n[0]); }
  return at.reverse().reduce((s, [i, h]) => s.slice(0, i) + h + s.slice(i), rest);
}
const LYRIC = /<lyric(?:\s[^>]*)?>[\s\S]*?<\/lyric\s*>/g, numOf = (l: string) => l.match(/number="(\d+)"/)?.[1] ?? '1';
const verse = (rest: string, n: number) => { const has = [...rest.matchAll(LYRIC)].map((l) => numOf(l[0])); const want = has.includes(String(n)) ? String(n) : has.includes('1') ? '1' : ''; return rest.replace(LYRIC, (l) => (numOf(l) === want ? l.replace(/number="\d+"/, 'number="1"') : '')); };
/** "1. Slow tide / 2. Slow tide": where a section's words change with each time, the number says which line to sing. */
function numbered(body: string, full: boolean): string {
  if (full) return body;
  let was = '1';
  return body.replace(MEASURE, (m) => {
    const ns = [...new Set([...m.matchAll(LYRIC)].map((l) => numOf(l[0])))].sort(), key = ns.join(); if (!ns.length) return m;
    const first = key !== was && ns.length > 1; was = key; if (!first) return m;
    const done = new Set<string>();
    return m.replace(LYRIC, (l) => { const n = numOf(l); if (done.has(n)) return l; done.add(n); return l.replace(/<text>/, `<text>${n}. `); });
  });
}
