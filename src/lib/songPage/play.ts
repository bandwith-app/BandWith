import { endingsOf, withEndings, type ChartBar, type SongChart } from '@/lib/ireal';
import { DEFAULT_TIME, normalizeTime } from '@/lib/meter';
import { textPieces, textSymbols, type TextSymbol } from '@/lib/musicSymbols';
import { unrollChart } from '@/lib/unrollChart';

/**
 * The song as it is played: one line of bars that the words, the chords and
 * the chart all read. A chart is short (repeats, endings, coda); this is what
 * it means, bar after bar.
 */
export interface PlayedBar { /** Its place in the song. */ i: number; /** Where it is written: section, bar. */ s: number; b: number; /** Which time this written bar is played (1, 2…). */ n: number; chords: string[]; /** Its meter. */ time: string }
export interface Played { s: number; n: number; label: string | null; bars: PlayedBar[] }

const memo = new WeakMap<SongChart, Played[]>();
export function playOut(chart: SongChart): Played[] {
  const was = memo.get(chart); if (was) return was;
  const out: Played[] = [], count = new Map<string, number>();
  let prev: { section: number; bar: number } | null = null;
  unrollChart(chart).forEach((u, i) => {
    const k = `${u.section}:${u.bar}`, n = u.part ? count.get(k)! : (count.get(k) ?? 0) + 1; count.set(k, n);
    // The same section again (a repeat, a jump back) is a new one, played after it. A 2nd ending is not.
    if (!prev || prev.section !== u.section || (!u.part && u.bar <= prev.bar)) out.push({ s: u.section, n, label: u.label, bars: [] });
    out[out.length - 1].bars.push({ i, s: u.section, b: u.bar, n, chords: u.chords, time: u.time });
    prev = u;
  });
  memo.set(chart, out); return out;
}
/** How many times each written bar is played, by "section:bar"; a section's own by "section". */
export function timesPlayed(chart: SongChart): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of playOut(chart)) for (const b of p.bars) { m.set(`${b.s}:${b.b}`, Math.max(b.n, m.get(`${b.s}:${b.b}`) ?? 0)); m.set(`${b.s}`, Math.max(b.n, m.get(`${b.s}`) ?? 0)); }
  return m;
}

/** What the band wrote on it, this time round. */
export const cueAt = (x: { cue?: string; times?: Record<number, string> }, n: number) => [x.cue, x.times?.[n]].filter(Boolean).join(' · ');
export const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
/** The band's words on a bar or a section that plays `played` times: every time, then one time only ("2nd: Build"). */
export const cuesOf = (x: { cue?: string; times?: Record<number, string> }, played: number) => [
  ...(x.cue ? [x.cue] : []),
  ...Object.entries(x.times ?? {}).flatMap(([n, t]) => (t && Number(n) <= played ? [played > 1 ? `${nth(Number(n))}: ${t}` : t] : [])),
];

const ROAD: TextSymbol['id'][] = ['repeat-times', 'dc', 'dc-al-coda', 'dc-al-fine', 'dc-al-ending', 'ds', 'ds-al-coda', 'ds-al-fine', 'ds-al-ending', 'to-coda', 'fine', 'end'];
export const marksOf = (b: ChartBar) => textSymbols(b.text);
export const hasMark = (b: ChartBar, re: RegExp) => marksOf(b).some((m) => re.test(m.id));
const bare = (b: ChartBar): ChartBar => {
  const { repeatStart, repeatEnd, ending, endings, segno, coda, doubleEnd, final, end, times, text, ...x } = b, t = marksOf(b).filter((m) => !ROAD.includes(m.id)).map((m) => m.text ?? '').filter(Boolean).join(' ');
  return { ...x, ...(t ? { text: t } : {}) };
};
export const hasRoad = (c?: SongChart | null) => !!c?.sections.some((s) => s.bars.some((b) => b.repeatStart || b.repeatEnd || b.ending || b.segno || b.coda || marksOf(b).some((m) => ROAD.includes(m.id) && m.id !== 'end')));

/** A written bar's name, the first time it is played, is its place on the chart; later times say which. */
export const cellOf = (b: { s: number; b: number; n: number }) => (b.n > 1 ? `${b.s}:${b.b}:${b.n}` : `${b.s}:${b.b}`);
/** For who doesn't read repeat signs: every bar, in the order it is played. */
export function writtenOut(chart: SongChart): { chart: SongChart; cells: string[][] } {
  const p = playOut(chart);
  let time = normalizeTime(chart.time) ?? DEFAULT_TIME;
  const sections = p.map((x) => {
    const s = chart.sections[x.s], cue = cueAt(s, x.n);
    return { label: x.label, ...(cue ? { cue } : {}), bars: x.bars.map((y) => { const b = s.bars[y.b], c = cueAt(b, y.n), { cue: _, span, time: own, ...r } = bare(b), meter = y.time !== time ? y.time : own; time = y.time; return { ...r, ...(meter ? { time: meter } : {}), chords: y.chords, ...(c ? { cue: c } : {}) }; }) };
  });
  const last = sections[sections.length - 1]?.bars; if (last?.length) last[last.length - 1] = { ...last[last.length - 1], final: true };
  return { chart: { ...chart, sections }, cells: p.map((x) => x.bars.map(cellOf)) };
}

/** "Verse · Chorus · Verse · Chorus". `say`: a section's name in the reader's language. */
export function orderOf(chart: SongChart, say = (l: string | null) => l || 'Start'): string {
  const out: [string, number][] = [];
  for (const p of playOut(chart)) { const l = say(p.label), was = out[out.length - 1]; if (was?.[0] === l) was[1]++; else out.push([l, 1]); }
  return out.map(([l, n]) => (n > 1 ? `${l} ×${n}` : l)).join(' · ');
}
/** A sign that leads nowhere, said in words. */
export function roadIssue(chart: SongChart, t: (s: string) => string = (s) => s): string | null {
  const bs = chart.sections.flatMap((s) => s.bars), some = (re: RegExp) => bs.some((b) => hasMark(b, re)), at = (f: (b: ChartBar) => unknown) => bs.findIndex(f);
  let open = false; for (const b of bs) { if (b.repeatStart) open = true; if (b.repeatEnd) open = false; }
  if (open) return t('Now tap the bar it goes back from: Repeat to here.');
  const one = at((b) => b.ending === 1); if (one >= 0) { const two = at((b) => (b.ending ?? 0) > 1); if (!bs.slice(one, two < 0 ? undefined : two).some((b) => b.repeatEnd)) return t('The 1st ending goes back from its last bar: Repeat to here.'); if (two < 0 && endingsOf(bs[one]).length < 2) return t('Now tap the bar where the 2nd ending starts.'); }
  if (some(/^ds/) && !bs.some((b) => b.segno)) return t('D.S. goes back to a segno. Tap that bar and add it.');
  const codas = bs.filter((b) => b.coda || hasMark(b, /^to-coda$/)).length;
  if (some(/al-coda$/) && codas < 2) return codas ? t('Al Coda needs two coda signs: where to leave, and where to land.') : t('Now add the coda sign twice: where to leave, and where to land.');
  if (some(/al-fine$/) && !some(/^fine$/)) return t('Al Fine stops at a Fine. Tap that bar and add it.');
  if (!some(/^d[cs]/)) { if (bs.some((b) => b.segno)) return t('The segno waits for a D.S. on a later bar.'); if (codas) return t('The coda sign waits for a D.S. or D.C. al Coda.'); if (some(/^fine$/)) return t('Fine waits for a D.S. or D.C. al Fine.'); }
  return null;
}

export type RoadKey = 'start' | 'end' | 'one' | 'two' | 'segno' | 'coda' | 'fine' | 'last' | 'ds-al-coda' | 'ds-al-fine' | 'dc-al-coda' | 'dc-al-fine';
export const JUMPS: Partial<Record<RoadKey, string>> = { 'ds-al-coda': 'D.S. al Coda', 'ds-al-fine': 'D.S. al Fine', 'dc-al-coda': 'D.C. al Coda', 'dc-al-fine': 'D.C. al Fine' };
export const onBar = (b: ChartBar, k: RoadKey): boolean =>
  k === 'start' ? !!b.repeatStart : k === 'end' ? !!b.repeatEnd : k === 'one' ? endingsOf(b).includes(1) : k === 'two' ? endingsOf(b).includes(2) : k === 'segno' ? !!b.segno : k === 'coda' ? !!b.coda || hasMark(b, /^to-coda$/) : k === 'last' ? !!b.final : marksOf(b).some((m) => m.id === k);
/** Some marks off, one on; the rest of what is written there keeps its letters. */
const withText = (b: ChartBar, drop: RegExp, add?: string): ChartBar => {
  const was = textPieces(b.text), kept = was.filter((p) => !drop.test(p.mark.id)), { text = '', ...r } = b;
  if (kept.length === was.length) return add ? { ...r, text: text ? `${text} ${add}` : add } : b;
  const end = was[was.length - 1].raw, left = kept.length === was.length - 1 && kept[kept.length - 1] === was[was.length - 2] ? text.trimEnd().slice(0, -end.length).trimEnd() : kept.map((p) => p.raw).join(' ');
  const t = [left, add].filter(Boolean).join(' ');
  return t ? { ...r, text: t } : r;
};
export const timesOn = (b: ChartBar) => marksOf(b).find((m) => m.id === 'repeat-times')?.n ?? 2;
export const setTimes = (b: ChartBar, n: number) => withText(b, /^repeat-times$/, n > 2 ? `${n}x` : undefined);
/** One sign on or off a bar. */
export function toggleRoad(b: ChartBar, k: RoadKey): ChartBar {
  const on = onBar(b, k), v = on ? undefined : true;
  switch (k) {
    case 'start': return { ...b, repeatStart: v };
    case 'end': return { ...(on ? setTimes(b, 2) : b), repeatEnd: v };
    case 'one': case 'two': { const n = k === 'one' ? 1 : 2; return withEndings(b, on ? endingsOf(b).filter((x) => x !== n) : [n]); }
    case 'segno': return { ...b, segno: v };
    case 'coda': return { ...withText(b, /^to-coda$/), coda: v };
    case 'last': return { ...b, final: v };
    case 'fine': return withText(b, /^fine$/, on ? undefined : 'Fine');
    default: return withText(b, /^d[cs]/, on ? undefined : JUMPS[k]);
  }
}
/** The bar closes a repeat with no endings: only then can it say how many times. */
export function counts(chart: SongChart, s: number, b: number): boolean {
  const bs = chart.sections.flatMap((x, i) => x.bars.map((y, j) => ({ y, here: i === s && j === b }))), z = bs.findIndex((x) => x.here); if (!bs[z]?.y.repeatEnd) return false;
  let a = z; while (a > 0 && !bs[a].y.repeatStart && !(a < z && bs[a - 1].y.repeatEnd)) a--;
  return !bs.slice(a, z + 1).some((x) => x.y.ending);
}
/** How many times a whole section plays, when only its two ends say so; null: its signs are finer than that. */
export function sectionPlays(bars: ChartBar[]): number | null {
  const a = bars[0], z = bars[bars.length - 1]; if (!a) return null;
  if (bars.some((b, i) => b.ending || (b.repeatStart && i) || (b.repeatEnd && i < bars.length - 1)) || !!a.repeatStart !== !!z.repeatEnd) return null;
  // "4x" with no signs, on any of its bars: the whole section, that many times.
  return a.repeatStart ? timesOn(z) : Math.max(1, ...bars.map((b) => marksOf(b).find((m) => m.id === 'repeat-times')?.n ?? 1));
}
export const setPlays = (bars: ChartBar[], n: number): ChartBar[] => bars.map((b, i) => { let x = setTimes(b, 1); if (!i) x = { ...x, repeatStart: n > 1 || undefined }; if (i === bars.length - 1) x = setTimes({ ...x, repeatEnd: n > 1 || undefined }, n); return x; });

// ── A chart written out in full, put back into repeats ──
type Sec = SongChart['sections'][number] & { last?: ChartBar[] };
const key = (b: ChartBar) => JSON.stringify([b.chords, b.time ?? '', b.span ?? 1, !!b.fermata, b.text ?? '', b.phrase?.xml ?? '', b.rhythm ?? '']);
const kind = (l: string | null) => (l ?? '').replace(/\s*\d+$/, '').trim().toLowerCase();
const like = (a: Sec, b: Sec) => kind(a.label) === kind(b.label), alike = (a: ChartBar[], b: ChartBar[]) => { let n = 0; while (n < a.length && n < b.length && key(a[n]) === key(b[n])) n++; return n; };
const eq = (a: Sec, b: Sec) => like(a, b) && a.bars.length === b.bars.length && alike(a.bars, b.bars) === a.bars.length;
const on = (s: Sec, i: number, p: (b: ChartBar) => ChartBar): Sec => { const j = i < 0 ? s.bars.length + i : i; return { ...s, bars: s.bars.map((b, x) => (x === j ? p(b) : b)) }; };
const place = (d: Sec[], i: number, f: (s: Sec) => Sec) => d.map((s, x) => (x === i ? f(s) : s));

/** Looking for repeats never holds up the page: past these it proposes the best found so far, or nothing. */
const MOST = 60, TRIES = 1500;
export function foldChart(chart: SongChart): SongChart | null {
  if (hasRoad(chart) || !chart.sections.length || chart.sections.length > MOST || chart.sections.some((s) => !s.bars.length)) return null;
  const S: Sec[] = chart.sections.map((s) => ({ label: s.label, bars: s.bars.map((b) => { const { cue, doubleEnd, final, ...r } = b; return r; }) })), N = S.length, total = S.reduce((n, s) => n + s.bars.length, 0);
  const plain = (s: Sec): Sec => ({ ...s, label: s.label?.replace(/\s*\d+$/, '') || s.label });
  const heads: { d: Sec[]; used: number; cost: number }[] = [{ d: [], used: 0, cost: 0 }];
  for (let d = 1; d < N - 1; d++) heads.push({ d: S.slice(0, d), used: d, cost: 0 });
  for (let i = 0; i < N; i++) for (let k = 1; i + 2 * k <= N; k++) {
    const B = S.slice(i, i + k); let c = 1;
    while (i + (c + 1) * k <= N && B.every((x, j) => eq(x, S[i + c * k + j]))) c++;
    const pre = S.slice(0, i), open = (d: Sec[]) => place(d, i, (s) => on(s, 0, (b) => ({ ...b, repeatStart: true })));
    for (let n = c; n > 1; n--) heads.push({ d: open([...pre, ...B.map(plain).map((s, j) => (j < k - 1 ? s : on(s, -1, (b) => ({ ...b, repeatEnd: true, ...(n > 2 ? { text: [b.text, `${n}x`].filter(Boolean).join(' ') } : {}) }))))]), used: i + n * k, cost: 1 });
    // All but the last bars: a 1st and a 2nd ending.
    const y = B[k - 1], z = S[i + 2 * k - 1], t = alike(y.bars, z.bars);
    if (c === 1 && like(y, z) && B.slice(0, -1).every((x, j) => eq(x, S[i + k + j])) && t >= 2 && t >= y.bars.length / 2 && t < y.bars.length && t < z.bars.length) {
      const both: Sec = { ...plain(y), last: z.bars, bars: [...y.bars.map((b, j) => ({ ...b, ...(j === t ? { ending: 1 } : {}), ...(j === y.bars.length - 1 ? { repeatEnd: true } : {}) })), ...z.bars.slice(t).map((b, j, a) => ({ ...b, ...(j ? {} : { ending: 2 }), ...(j === a.length - 1 ? { doubleEnd: true } : {}) }))] };
      heads.push({ d: open([...pre, ...B.slice(0, -1).map(plain), both]), used: i + 2 * k, cost: 2 });
    }
  }
  const all: { d: Sec[]; cost: number }[] = [];
  const played = (s: Sec) => s.last ?? s.bars, sameAs = (a: Sec, b: Sec) => like(a, b) && a.bars.length > 0 && played(a).length === b.bars.length && alike(played(a).map(strip), b.bars) === b.bars.length;
  const saved = (h: { d: Sec[]; used: number; cost: number }) => S.slice(0, h.used).reduce((n, s) => n + s.bars.length, 0) - h.d.reduce((n, s) => n + s.bars.length, 0) - h.cost;
  for (const { h } of heads.map((h) => ({ h, n: saved(h) })).sort((a, b) => b.n - a.n)) {
    if (all.length > TRIES) break;
    if (h.cost) all.push({ d: [...h.d, ...S.slice(h.used)], cost: h.cost });
    // Something new, then back to a part already written: D.S. or D.C.
    for (let m = h.used + 1; m < N && all.length <= TRIES; m++) for (let q = 0; q < h.d.length; q++) {
      const X = S.slice(m); let x = 0, r = q;
      while (x < X.length && r < h.d.length && sameAs(h.d[r], X[x])) { x++; r++; }
      const go = (to: 'Coda' | 'Fine', d: Sec[], tail: Sec[]) => {
        const back = q ? place(d, q, (s) => on(s, 0, (b) => ({ ...b, segno: true }))) : d, M = S.slice(h.used, m);
        all.push({ d: [...back, ...place(M, M.length - 1, (s) => on(s, -1, (b) => ({ ...b, doubleEnd: true, text: [b.text, `D.${q ? 'S' : 'C'}. al ${to}`].filter(Boolean).join(' ') }))), ...tail], cost: h.cost + 3 });
      };
      if (x === X.length && x) { go('Fine', place(h.d, r - 1, (s) => on(s, -1, (b) => ({ ...b, text: [b.text, 'Fine'].filter(Boolean).join(' ') }))), []); continue; }
      const t = r < h.d.length && like(h.d[r], X[x]) ? alike(h.d[r].bars.map(strip), X[x].bars) : 0;
      const land = (tail: Sec[]) => tail.map((s, i) => (i ? s : on(s, 0, (b) => ({ ...b, coda: true }))));
      if (t && t < h.d[r].bars.length && (t < X[x].bars.length || x + 1 < X.length)) go('Coda', place(h.d, r, (s) => on(s, t - 1, (b) => ({ ...b, coda: true }))), land([...(t < X[x].bars.length ? [{ label: 'Coda', bars: X[x].bars.slice(t) }] : []), ...X.slice(x + 1)]));
      else if (x && x < X.length) go('Coda', place(h.d, r - 1, (s) => on(s, -1, (b) => ({ ...b, coda: true }))), land(X.slice(x)));
    }
  }
  // Kept only when it plays exactly the same song.
  const heard = (c: SongChart) => unrollChart(c).map((u) => { const b = c.sections[u.section].bars[u.bar]; return JSON.stringify([u.chords, u.time, !!u.hold, b.phrase?.xml, b.rhythm]); }).join();
  const want = playOut(chart).flatMap((p) => p.bars), song = heard(chart), size = (c: { d: Sec[]; cost: number }) => c.d.reduce((n, s) => n + s.bars.length, 0) + c.cost;
  for (const c of all.filter((x) => total - size(x) >= 4).sort((a, b) => size(a) - size(b))) {
    const next: SongChart = { ...chart, sections: c.d.map(({ last, ...s }) => ({ ...s })) }, tail = next.sections[next.sections.length - 1];
    if (!hasMark(tail.bars[tail.bars.length - 1], /^d[cs]/) && !tail.bars[tail.bars.length - 1].repeatEnd) tail.bars = on(tail, -1, (b) => ({ ...b, doubleEnd: undefined, final: true })).bars;
    const got = playOut(next), flat = got.flatMap((p) => p.bars);
    if (flat.length !== want.length || heard(next) !== song) continue;
    // The band's words stay with the time they were written for.
    const put = (e: { cue?: string; times?: Record<number, string> }, cues: (string | undefined)[]) => { if (cues.every((x) => x === cues[0])) { if (cues[0]) e.cue = cues[0]; } else e.times = Object.fromEntries(cues.flatMap((x, i) => (x ? [[i + 1, x]] : []))); };
    const by = new Map<string, (string | undefined)[]>(), secs = new Map<number, (string | undefined)[]>();
    flat.forEach((b, i) => { const k = `${b.s}:${b.b}`; by.set(k, [...(by.get(k) ?? []), chart.sections[want[i].s].bars[want[i].b].cue]); });
    for (const p of got) { const o = want[p.bars[0].i]; secs.set(p.s, [...(secs.get(p.s) ?? []), o.b ? undefined : chart.sections[o.s].cue]); }
    next.sections = next.sections.map((s, i) => { const e = { ...s, bars: s.bars.map((b, j) => { const y = { ...b }; put(y, by.get(`${i}:${j}`) ?? []); return y; }) }; put(e, secs.get(i) ?? []); return e; });
    return next;
  }
  return null;
}
const strip = (b: ChartBar): ChartBar => bare(b);
