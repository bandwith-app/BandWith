import { buildChordSync } from '@/lib/chordSync';
import { borrowedRows, rowLoop } from '@/lib/chordRows';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import type { FollowContext } from '@/lib/followTempo';
import { parseLyrics } from '@/lib/lyrics';
import { normalizeLyrics } from '@/lib/songFormat';
import { chordLabel, endingsOf, type ChartBar, type SongChart } from '@/lib/ireal';
import { KIND, musicXmlForm } from '@/lib/musicxml';
import { OWN_KIND, ownDegree } from '@/lib/score/labels';
import { partXml, scoreParts, type ScorePart } from '@/lib/score/parts';
import { putFor, tagsOf, without, withoutRoad } from '@/lib/score/tags';
import { instrumentsOf } from '@/lib/score/written';
import { withCue } from './bandSigns';
import { toToken } from './chordToken';
import { prefersFlats, transposeChord } from '@/lib/transpose';
import { atBar } from './drawnCell';
import { cellOf, cueAt, cuesOf, hasMark, marksOf, playOut, timesPlayed, writtenOut } from './play';

/**
 * The score on the song's own structure. The notes are the file's; the
 * repeats, the chords, the sections and the band's signs are the chart's, so
 * changing them once changes them for who reads words, chords, chart or notes.
 * The two are laid one on the other bar by bar as they are PLAYED: how each
 * is written (repeats, endings, in full) doesn't matter.
 */
export interface Linked {
  base: SongChart;
  measures: number[];
  parts: ScorePart[];
  follows: boolean;
  bars: number;
  /** Each bar played, in order: the name the song gives it, when `base` isn't the song's own chart. */
  names?: string[];
}
const flat = (c: SongChart) => playOut(c).flatMap((p) => p.bars);
const cache = new Map<string, { form: ReturnType<typeof musicXmlForm>; parts: ScorePart[] } | null>();
onDeviceAccountLeaves(() => {
  cache.clear();
});
const readXml = (xml: string) => {
  if (!cache.has(xml)) { try { cache.set(xml, { form: musicXmlForm(xml), parts: scoreParts(xml) }); } catch { cache.set(xml, null); } }
  return cache.get(xml)!;
};
/** A song with a score and nothing else runs on the score's own bars. */
export const formOf = (xml?: string): SongChart | null => (xml ? (readXml(xml)?.form.chart ?? null) : null);
export const partsOf = (xml?: string): ScorePart[] => (xml ? (readXml(xml)?.parts ?? []) : []);

/**
 * The chords over the words, bar by bar as they are played. Only when their bars are known: the lines were
 * synced with the song, or chord rows say how many bars each part has. Null: they are not, and nothing is guessed.
 */
export function wordChords(ctx: FollowContext | null | undefined, lyrics: string | null | undefined): string[][] | null {
  const tl = ctx?.timeline;
  if (!ctx || !tl || tl.source !== 'lyrics' || !lyrics) return null;
  const said = parseLyrics(normalizeLyrics(lyrics)), rows = borrowedRows(said);
  if (!tl.timedLines && !said.every((s, i) => !!rows[i] || s.lines.some((l) => rowLoop(l)))) return null;
  const { lyric, ticksAt: bars } = buildChordSync(ctx, null, lyrics);
  if (!lyric.length) return null;
  return tl.bars.map((b, i) => {
    const beats: string[] = Array.from({ length: b.meter.num }, () => '/');
    const own = lyric.filter((e) => e.tick >= bars[i] && e.tick < bars[i + 1]);
    own.forEach((e) => { const at = Math.min(beats.length - 1, Math.round(((e.tick - bars[i]) * beats.length) / (bars[i + 1] - bars[i]))); beats[at] = toToken(e.chord) ?? e.chord; });
    if (!own.length) return [];
    return beats.slice(1).every((c) => c === '/') ? [beats[0]] : beats;
  });
}

/** `bars`: how many the song plays. Null: not a score that can be read. */
export function link(xml: string, own: SongChart | null | undefined, bars: number, /** A song of words only: the chords over them, one list for each bar it plays (wordChords). */ chords?: string[][] | null, /** The song's chords are another key's than the notes' (bandScore): the file's own are written. */ fileOnly?: boolean): Linked | null {
  const l = linked(xml, own, bars, chords);
  if (!l || !fileOnly) return l;
  const file = readXml(xml)!.form.chart;
  return { ...l, base: { ...l.base, sections: l.base.sections.map((s, i) => ({ ...s, bars: s.bars.map((b, j) => ({ ...b, chords: file.sections[i]?.bars[j]?.chords ?? [] })) })) } };
}

function linked(xml: string, own: SongChart | null | undefined, bars: number, chords?: string[][] | null): Linked | null {
  const f = readXml(xml); if (!f) return null;
  const { form, parts } = f, chart = form.chart, F = flat(chart), P = own ? flat(own) : null, out = { measures: form.measures, parts, bars: F.length };
  // Words and no chart: the bars are the song's by their place, when there are as many.
  if (!own || !P) {
    const follows = F.length === bars, names = F.map((_, i) => atBar(i));
    if (!follows || chords?.length !== F.length) return { ...out, base: chart, follows, names };
    const said: SongChart = { ...chart, sections: chart.sections.map((s) => ({ ...s, bars: s.bars.map((b) => ({ ...b })) })) };
    F.forEach((f, i) => { if (f.n === 1) said.sections[f.s].bars[f.b].chords = chords[i]; });
    return { ...out, base: said, follows, names };
  }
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
  return { ...out, base, follows: true, names: P.map(cellOf) };
}

/** What the song calls each bar of `l.base`, written short ("0:3") or in full ("0:3:2"): one name, or several with a space between. */
function songNames(l: Linked): (cell: string) => string {
  if (!l.names) return (c) => c;
  const all = new Map<string, string[]>();
  flat(l.base).forEach((b, i) => {
    const name = l.names![i];
    if (!name) return;
    const short = `${b.s}:${b.b}`;
    all.set(`=${cellOf(b)}`, [name]);
    all.set(short, [...(all.get(short) ?? []), name]);
  });
  return (c) => (all.get(c) ?? []).join(' ');
}
/** The whole score as it is in the file, every part on its own staff: the song's name for each of its measures. */
export function fileCells(l: Linked): string[] {
  const name = songNames(l), out: string[] = [];
  l.base.sections.flatMap((s, i) => s.bars.map((_, j) => name(`${i}:${j}`))).forEach((c, i) => { out[l.measures[i]] = c; });
  return Array.from(out, (c) => c ?? '');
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
  return `<harmony><root><root-step>${r}</root-step>${a ? `<root-alter>${alter(a)}</root-alter>` : ''}</root>${kind !== undefined ? `<kind>${kind}</kind>` : OWN_KIND}${br ? `<bass><bass-step>${br}</bass-step>${ba ? `<bass-alter>${alter(ba)}</bass-alter>` : ''}</bass>` : ''}${kind !== undefined ? '' : ownDegree(chordLabel(`C${q}`).slice(1))}</harmony>`;
}
/** What the chart says better: it goes, the rest (dynamics, tempo) stays. */
const strip = (m: string) => withoutRoad(without(m, 'harmony', 'barline', 'print'));

const attributesOf = (bar: string) => tagsOf(bar, 'attributes').map((a) => a.text);
/** What a bar says before its first note, and the rest of it: a clef, a key or an instrument in the middle stays where it is. */
const headOf = (bar: string) => {
  const first = tagsOf(bar, 'note', 'backup', 'forward')[0], sounds = /<(?:pitch|unpitched)>/.test(bar), mine = tagsOf(bar, 'attributes').filter((a) => !sounds || !first || a.from < first.from);
  return { attrs: mine.map((a) => a.text).join(''), rest: putFor(bar, mine, () => '') };
};

const bracket = (bs: ChartBar[], i: number) => {
  let s = i; while (s > 0 && !bs[s].ending && !bs[s - 1].repeatEnd && !bs[s - 1].final) s--;
  const n = bs[s].ending; if (!n) return null;
  const closed = !!bs[i].repeatEnd || !!bs[i].final;
  const all = endingsOf(bs[s]);
  return { all, first: s === i, last: closed || i === bs.length - 1 || !!bs[i + 1].ending || !!bs[i + 1].repeatStart || (n > 1 && !bs[i + 1].ending && i - s >= 1), closed };
};

/**
 * The free words of the file, by measure, in every part. Each part's page has its own drawn by the engraver, so the
 * same words that reached the chart (read off one part) are not written again over the bars, in that part or another.
 */
function wordsInFile(xml: string): (m: number) => Set<string> {
  const plain = (w: string) => w.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  const parts = tagsOf(xml.replace(/<!--[\s\S]*?(?:-->|$)/g, ' '), 'part').map((p) => tagsOf(p.inner, 'measure').map((x) => tagsOf(strip(x.inner), 'words').map((w) => plain(w.inner)).filter(Boolean)));
  return (m) => new Set(parts.flatMap((p) => (p[m]?.length ? [...p[m], p[m].join(' ')] : [])));
}

/** One part, dressed for one reader. `full`: every bar in playing order. `room`: the filler that holds a row of signs its place. */
export function dress(xml: string, l: Linked, part: string, o: { full: boolean; signs: boolean; room: (px: number) => string }): Sheet | null {
  const src = partXml(xml, part); if (!src) return null;
  const { base } = l, body = tagsOf(src, 'part')[0], all = tagsOf(body.inner, 'measure').map((m) => m.inner), pitched = /<pitch>/.test(body.inner);
  const starts = base.sections.map((_, i) => base.sections.slice(0, i).reduce((n, s) => n + s.bars.length, 0));
  const shown = o.full ? writtenOut(base) : { chart: base, cells: base.sections.map((s, i) => s.bars.map((_, j) => `${i}:${j}`)) };
  const P = o.full ? flat(base) : null, times = timesPlayed(base), bs = shown.chart.sections.flatMap((s) => s.bars), named = songNames(l), cells = shown.cells.flat().map((c) => (o.full && l.names ? named(`=${c}`) : named(c)));
  // A trumpet reads a tone up: its chords are written where its notes are, also from where the player takes another instrument.
  const key = base.key ?? readXml(xml)?.form.chart.key, hands = instrumentsOf(all), read = (c: string, up: number) => (up ? transposeChord(c, up, prefersFlats(key, up)) : c);
  const codas = bs.flatMap((b, i) => (b.coda ? [i] : [])), over = new Map<number, Over>(), out: string[] = [];
  // The chord that holds, and for whom it was written: an instrument that changes under it needs its name again.
  let was = '', held: string[] = [], heldUp = 0;
  const silent = new Set<number>(), written = wordsInFile(xml);
  shown.chart.sections.forEach((s, si) => s.bars.forEach((b, bi) => {
    const i = out.length, p = P?.[i], m = l.measures[p ? starts[p.s] + p.b : i], inner = strip(all[m] ?? ''), ups = notesOf(all[m] ?? '').map((n) => -(hands[m]?.(n.from)?.chromatic ?? 0) % 12);
    let { attrs, rest } = headOf(inner);
    if (!i && m !== l.measures[0] && !attrs) attrs = attributesOf(strip(all[l.measures[0]] ?? ''))[0] ?? '';
    if (i && o.full && m === l.measures[0]) attrs = '';
    // The words of this time round only; written short, each verse's line starts with its number.
    if (p) rest = verse(rest, p.n);
    const plays = o.full ? 1 : times.get(`${si}:${bi}`) ?? 1;
    // Chords: not for drums, and not again while they stay the same.
    const now = b.chords.join(' '), same = now === '%' ? !!was || !held.length : now === was && bi > 0, from = was ? heldUp : ups[0]; if (now !== '%') held = b.chords; was = held.join(' '); heldUp = ups[ups.length - 1] ?? heldUp;
    // Resting, a player counts bars: the engraver makes one long rest of them.
    const rests = !/<(?:pitch|unpitched)>/.test(rest);
    if (rests) was = '';
    if (pitched && !rests) rest = withChords(rest, held, { all: !same, from, ups, read });
    const theirs = written(m), ends = marksOf(b), end = ends.filter((t) => /^(d[cs]|fine|repeat-times|comment)/.test(t.id) && !(t.id === 'comment' && theirs.has(t.text ?? ''))).map((t) => (t.id === 'repeat-times' ? `${t.n}×` : t.text ?? ROAD[t.id] ?? '')).filter(Boolean);
    const leaves = (codas.includes(i) && codas.indexOf(i) < codas.length - 1) || hasMark(b, /^to-coda$/);
    const v: Over = { label: bi ? undefined : s.label ?? undefined, symbols: [...(b.segno ? ['segno' as const] : []), ...(b.coda && !leaves ? ['coda' as const] : [])], cues: o.signs ? [...(bi ? [] : cuesOf(s, o.full ? 1 : times.get(`${si}`) ?? 1)), ...cuesOf(b, plays)] : [], end, toCoda: leaves || undefined };
    let head: string[] = [], tail: string[] = [];
    if (v.label || v.symbols.length || v.cues.length) head = Array.from({ length: Math.max(1, v.cues.length) }, (_, k) => row(i, 'a', o.room(cueWide(v.cues[k]) + (k ? 0 : wide(v)))));
    if (v.end.length || v.toCoda) tail = [row(i, 'z', o.room(24))];
    if (head.length || tail.length) over.set(i, v);
    const e = bracket(bs, i), left = (b.repeatStart ? '<bar-style>heavy-light</bar-style>' : '') + (e?.first ? `<ending number="${e.all.join(',')}" type="start">${e.all.join(', ')}.</ending>` : '') + (b.repeatStart ? '<repeat direction="forward"/>' : '');
    const last = b.final || i === bs.length - 1, right = (b.repeatEnd || last ? '<bar-style>light-heavy</bar-style>' : b.doubleEnd ? '<bar-style>light-light</bar-style>' : '') + (e?.last ? `<ending number="${e.all.join(',')}" type="${e.closed ? 'stop' : 'discontinue'}"/>` : '') + (b.repeatEnd ? '<repeat direction="backward"/>' : '');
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
  return { xml: `${src.slice(0, body.from)}${body.open}${numbered(out.join(''), o.full)}</part>${src.slice(body.to)}`, cells, over };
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
const beforeLast = (rest: string, tail: string) => { if (!tail) return rest; const ns = tagsOf(rest, 'note').filter((n) => !/<chord\s*\/>/.test(n.text)), at = ns[ns.length - 1]?.from ?? 0; return rest.slice(0, at) + tail + rest.slice(at); };
const hold = (rest: string) => { const ns = tagsOf(rest, 'note'), n = ns[ns.length - 1]; return !n || /<fermata/.test(rest) ? rest : rest.slice(0, n.from) + n.text.replace(/<lyric|<\/note/, (t) => `<notations><fermata type="upright"/></notations>${t}`) + rest.slice(n.to); };
/** The notes of the first voice, one for each moment. */
const notesOf = (bar: string) => { const voice = bar.search(/<backup/); return tagsOf(bar.slice(0, voice < 0 ? undefined : voice), 'note').filter((n) => !/<chord\s*\/>/.test(n.text)); };
/**
 * Each chord at its share of the bar: on the note that sounds there, or the next one, written for the instrument that
 * plays that note (`ups`). `all` false: the chords of the bar before go on, and only an instrument taken in the
 * meantime (`from`: the one before) has the chord named again.
 */
function withChords(rest: string, chords: string[], o: { all: boolean; from: number; ups: number[]; read: (chord: string, up: number) => string }): string {
  const ns = notesOf(rest), total = ns.reduce((n, x) => n + timeOf(x.text), 0);
  const at: [number, string][] = []; let t = 0, k = 0, on = o.all, now = '', last = o.from;
  ns.forEach((n, i) => {
    const up = o.ups[i] ?? last, here: string[] = [], turned = up !== last; last = up;
    while (k < chords.length && (k * total) / chords.length <= t + 1e-6) here.push(chords[k++]);
    const said = here.filter((c) => harmony(c)); now = said[said.length - 1] ?? now; on ||= turned;
    const h = (said.length ? (on ? said : []) : turned && now ? [now] : []).map((c) => harmony(o.read(c, up))).join('');
    if (h) at.push([n.from, h]);
    t += timeOf(n.text);
  });
  return at.reverse().reduce((s, [i, h]) => s.slice(0, i) + h + s.slice(i), rest);
}
const numOf = (l: string) => l.match(/number="(\d+)"/)?.[1] ?? '1';
const verse = (rest: string, n: number) => { const ls = tagsOf(rest, 'lyric'), has = ls.map((l) => numOf(l.text)); const want = has.includes(String(n)) ? String(n) : has.includes('1') ? '1' : ''; return putFor(rest, ls, (l) => (numOf(l.text) === want ? l.text.replace(/number="\d+"/, 'number="1"') : '')); };
/** "1. Slow tide / 2. Slow tide": where a section's words change with each time, the number says which line to sing. */
function numbered(body: string, full: boolean): string {
  if (full) return body;
  let was = '1';
  return putFor(body, tagsOf(body, 'measure'), ({ text: m }) => {
    const ls = tagsOf(m, 'lyric'), ns = [...new Set(ls.map((l) => numOf(l.text)))].sort(), key = ns.join(); if (!ns.length) return m;
    const first = key !== was && ns.length > 1; was = key; if (!first) return m;
    const done = new Set<string>();
    return putFor(m, ls, ({ text: l }) => { const n = numOf(l); if (done.has(n)) return l; done.add(n); return l.replace(/<text>/, `<text>${n}. `); });
  });
}
