import { endingsOf, type ChartBar, type SongChart } from '@/lib/ireal';
import { parseLyrics } from '@/lib/lyrics';
import { DEFAULT_TIME, normalizeTime } from '@/lib/meter';
import { textPieces } from '@/lib/musicSymbols';
import { addPhraseBar, dropPhraseBar, phraseAt } from '@/lib/phrase';
import { normalizeLyrics } from '@/lib/songFormat';
import { barText, toToken } from './charts';

/**
 * Changing a chart by hand: a bar's chords, bars and sections put in, moved,
 * taken out. Its repeats are play.ts's.
 *
 * What is not touched keeps what it plays: a bar that says "same as the one
 * before" writes its chord when another one comes before it, and the meter of
 * a time sign that goes stays with the bars after it. A chart that is only
 * opened is never written.
 */
type Section = SongChart['sections'][number];
type Sections = SongChart['sections'];

/** "Same as the bar before": a new bar is quiet until something is written on it. */
export const EMPTY = '%';
const TWO = '%%';
const alone = (b: ChartBar) => (b.chords.length === 1 ? b.chords[0] : undefined);
const blank = (n: number): ChartBar[] => Array.from({ length: n }, () => ({ chords: [EMPTY] }));

/** No empty keys left behind: a sign on and off again leaves the bar as it was. */
export const tidy = (b: ChartBar): ChartBar => {
  if (!Object.values(b).some((v) => v === undefined)) return b;
  return Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) as unknown as ChartBar;
};

// ── What every bar plays, kept while the others move ──

/** A bar with what it played before the change: its chords (two for a two-bar repeat) and its meter. */
type Kept = ChartBar & { was?: { chords: string[][]; time: string } };
const startOf = (c: SongChart) => normalizeTime(c.time) ?? DEFAULT_TIME;

/** Walks the bars as they are written: each one with the chords and the meter it has there. */
function walk(sections: Sections, time: string, see: (b: Kept, chords: string[][], time: string) => Kept[], fresh?: (b: Kept) => boolean): Sections {
  const heard: string[][] = [];
  const last = () => heard[heard.length - 1] ?? [];
  return sections.map((s) => ({
    ...s,
    bars: s.bars.flatMap((b: Kept) => {
      const x = alone(b);
      const now = x === EMPTY ? [last()] : x === TWO ? [heard[heard.length - 2] ?? last(), last()] : [b.chords];
      const inForce = normalizeTime(b.time) ?? time;
      const out = see(b, now, inForce);
      if (fresh?.(b)) {
        // Still to be written: no other bar may lean on it.
        time = inForce;
        heard.push(['']);
        return out;
      }
      for (const y of out) {
        time = normalizeTime(y.time) ?? time;
        heard.push(...(out.length > 1 || !y.span ? [alone(y) === EMPTY ? last() : y.chords] : now));
      }
      return out;
    }),
  }));
}
/** A two-bar repeat, as its two bars: what opens it stays on the first, what closes it goes to the second. */
const split = ({ span: _span, repeatEnd, doubleEnd, final, end, text, ...b }: Kept, [x, y]: string[][]): Kept[] => [
  { ...b, chords: [...x] },
  { chords: [...y], ...(repeatEnd ? { repeatEnd } : {}), ...(doubleEnd ? { doubleEnd } : {}), ...(final ? { final } : {}), ...(end ? { end } : {}), ...(text ? { text } : {}) },
];

/** Bars and sections change place (`f`): the ones that stay play the chords and the meter they had, and the last bar line is the last. */
function moved(c: SongChart, f: (s: Sections) => Sections): SongChart {
  const z = c.sections[c.sections.length - 1]?.bars;
  const closed = !!z?.[z.length - 1]?.final;
  const kept = walk(c.sections, startOf(c), (b, chords, time) => [{ ...b, was: { chords, time } }]);
  if (closed) {
    const l = kept[kept.length - 1].bars;
    const { final: _final, ...rest } = l[l.length - 1];
    l[l.length - 1] = rest;
  }
  const sections = walk(f(kept), startOf(c), ({ was, ...b }, chords, now) => {
    if (!was) return [b];
    const late = now !== was.time ? { ...b, time: was.time } : b;
    if (JSON.stringify(chords) === JSON.stringify(was.chords)) return [late];
    return was.chords.length > 1 ? split(late, was.chords) : [{ ...late, chords: [...was.chords[0]] }];
  }, (b) => !b.was);
  if (closed) {
    const end = [...sections].reverse().find((s) => s.bars.length)?.bars;
    if (end) end[end.length - 1] = { ...end[end.length - 1], final: true };
  }
  return { ...c, sections };
}

// ── One bar ──

/** One bar changed in its place; every other one is the same object. */
export const editBar = (c: SongChart, s: number, b: number, f: (b: ChartBar) => ChartBar): SongChart => ({
  ...c,
  sections: c.sections.map((x, i) => (i === s ? { ...x, bars: x.bars.map((y, j) => (j === b ? tidy(f(y)) : y)) } : x)),
});
/** Other chords in a bar. The first of a two-bar repeat: the second keeps what it played. */
export function setBarChords(c: SongChart, s: number, b: number, chords: string[]): SongChart {
  if (alone(c.sections[s].bars[b]) !== TWO) return editBar(c, s, b, (x) => ({ ...x, chords }));
  const at = c.sections[s].bars[b];
  const sections = walk(c.sections, startOf(c), (x, was) => (x === at ? split(x, was) : [x]));
  return editBar({ ...c, sections: c.sections.map((x, i) => (i === s ? sections[i] : x)) }, s, b, (x) => ({ ...x, chords }));
}
const plainKeys = (x: string) => x.replace(/♭/g, 'b').replace(/♯/g, '#');
/** A bar's chords as they are typed: "Bb F#m7". */
export const asTyped = (chords: string[]) => plainKeys(barText(chords));
/** The most chords a bar takes, unless it already had more. */
export const MAX_CHORDS = 4;
/**
 * Chords as typed ("C G/B") in the chart's own spelling; null: something there
 * isn't a chord. Those the bar already has stay as they are stored.
 */
export function typedChords(typed: string, on: ChartBar, before: boolean): string[] | null {
  const free = [...on.chords];
  const out = typed.trim().split(/\s+/).filter(Boolean).map((x) => {
    const k = free.findIndex((c) => asTyped([c]) === plainKeys(x) || c === x);
    if (k >= 0) return free.splice(k, 1)[0];
    if (/^n\.?c\.?$/i.test(x)) return 'N.C.';
    // A phone may leave the first letter small.
    return toToken(x) ?? toToken(x[0].toUpperCase() + x.slice(1));
  });
  if (!out.length || out.length > Math.max(MAX_CHORDS, on.chords.length) || out.some((x) => !x)) return null;
  if (out.some((x) => x === EMPTY || x === TWO) && (out.length > 1 || !before)) return null;
  return out as string[];
}

/** A song as it is stored: what a new chart starts from. */
export interface ChartSource {
  title: string;
  key?: string | null;
  bpm?: number | null;
  time_signature?: string | null;
  lyrics?: string | null;
}
export const blankChart = (s: ChartSource): SongChart => ({
  v: 1,
  source: 'audio-analysis',
  made: true,
  title: s.title,
  ...(s.key ? { key: s.key.replace(/m$/, '-') } : {}),
  ...(s.bpm ? { bpm: s.bpm } : {}),
  time: s.time_signature || DEFAULT_TIME,
  sections: [],
});
/** From the chords on the words: one bar for each. */
export const fromWords = (s: ChartSource): SongChart => ({
  ...blankChart(s),
  sections: parseLyrics(normalizeLyrics(s.lyrics))
    .map((x) => ({
      label: x.name || null,
      bars: x.lines.flatMap((l) =>
        [...l.matchAll(/\[([^\]]+)\]/g)].flatMap((m) => {
          const c = toToken(m[1]);
          return c ? [{ chords: [c] }] : [];
        }),
      ),
    }))
    .filter((x) => x.bars.length),
});

// ── Sections ──

/** Four bars at the end; `first`: what the first one plays. */
export const addSection = (c: SongChart, label: string, first = 'C'): SongChart => {
  const n = label === 'Verse' ? c.sections.filter((s) => /^Verse/.test(s.label ?? '')).length : 0;
  return moved(c, (s) => [...s, { label: n ? `Verse ${n + 1}` : label, bars: [{ chords: [first] }, ...blank(3)] }]);
};
export const nameSection = (c: SongChart, i: number, label: string): SongChart => ({
  ...c,
  sections: c.sections.map((x, k) => (k === i ? { ...x, label: label || null } : x)),
});
const JUMP = /^(?:d[cs]|fine$|to-coda$|end$)/;
/** What is written on a bar without some of its marks; the rest as it was. */
const without = ({ text, ...b }: Kept, drop: RegExp): Kept => {
  const kept = textPieces(text).filter((p) => !drop.test(p.mark.id)).map((p) => p.raw).join(' ');
  return kept ? { ...b, text: kept } : b;
};
/** The same bars again, right after. Its repeats come along when they are whole; jumps, segno and coda are one per song. */
export const copySection = (c: SongChart, i: number): SongChart =>
  moved(c, (s) => {
    let open = 0;
    const whole = s[i].bars.every((b) => (open += b.repeatStart ? 1 : 0) <= 1 && (open -= b.repeatEnd ? 1 : 0) >= 0) && !open;
    const bars = s[i].bars.map((b) => {
      const { segno: _segno, coda: _coda, final: _final, end: _end, repeatStart, repeatEnd, ending, endings, ...x } = without(b, JUMP);
      return { ...x, chords: [...b.chords], ...(whole ? { ...(repeatStart ? { repeatStart } : {}), ...(repeatEnd ? { repeatEnd } : {}), ...(ending ? { ending } : {}), ...(ending && endings ? { endings } : {}) } : {}) };
    });
    return [...s.slice(0, i + 1), { ...s[i], bars }, ...s.slice(i + 1)];
  });
export const moveSection = (c: SongChart, i: number, by: number): SongChart => {
  const j = i + by;
  if (j < 0 || j >= c.sections.length) return c;
  return moved(c, (s) => {
    const l = [...s];
    [l[i], l[j]] = [l[j], l[i]];
    return l;
  });
};

// ── Bars ──

const at = (s: Sections, i: number, f: (x: Section) => Section): Sections => s.map((x, k) => (k === i ? f(x) : x));

/** A bar after this one (`copy`: the same). What closes there, a repeat or a double bar line, goes to the new one. */
export const addBar = (c: SongChart, i: number, j: number, copy = false): SongChart =>
  moved(c, (s) =>
    at(s, i, (sec) => {
      let b: Kept[] = sec.bars;
      // Inside a phrase, the phrase gets an empty bar there too.
      const p = phraseAt(b, j);
      if (p >= 0 && p + b[p].phrase!.bars - 1 > j) b = b.map((x, k) => (k === p ? { ...x, phrase: addPhraseBar(x.phrase!, j - p) } : x));
      const { repeatEnd, doubleEnd, end, ...x } = b[j];
      const times = repeatEnd ? textPieces(x.text).filter((t) => t.mark.id === 'repeat-times') : [];
      const jumps = j === b.length - 1 ? textPieces(x.text).filter((t) => JUMP.test(t.mark.id)) : [];
      const text = [...times, ...jumps].map((t) => t.raw).join(' ');
      let left: Kept = x;
      if (times.length) left = without(left, /^repeat-times$/);
      if (jumps.length) left = without(left, JUMP);
      const same = copy
        ? {
            chords: [...b[j].chords],
            ...(x.span ? { span: x.span } : {}),
            ...(x.was ? { was: x.was } : {}),
            ...(x.cue ? { cue: x.cue } : {}),
            ...(x.fermata ? { fermata: true } : {}),
            ...(x.rhythm ? { rhythm: x.rhythm } : {}),
            ...(x.phrase?.bars === 1 ? { phrase: x.phrase } : {}),
          }
        : { chords: [EMPTY] };
      const next: Kept = { ...same, ...(repeatEnd ? { repeatEnd } : {}), ...(doubleEnd ? { doubleEnd } : {}), ...(end ? { end } : {}), ...(text ? { text } : {}) };
      return { ...sec, bars: [...b.slice(0, j), left, next, ...b.slice(j + 1)] };
    }),
  );

/** The bar before or after, over the sections' ends. */
const near = (s: Sections, i: number, j: number, by: 1 | -1): [number, number] | null => {
  const flat = s.flatMap((x, a) => x.bars.map((_, b) => [a, b] as [number, number]));
  return flat[flat.findIndex(([a, b]) => a === i && b === j) + by] ?? null;
};
/** `whole`: its section goes too, with everything written on it. */
function cut(s: Sections, i: number, j: number, whole: boolean): Sections {
  const x: Kept = s[i].bars[j];
  const next = near(s, i, j, 1);
  const prev = near(s, i, j, -1);
  const opens: Partial<ChartBar> = {};
  const closes: Partial<ChartBar> = {};
  if (x.repeatStart && !x.repeatEnd) opens.repeatStart = true;
  if (x.repeatEnd && !x.repeatStart) closes.repeatEnd = true;
  const text = textPieces(x.text).filter((t) => (x.repeatEnd && !x.repeatStart && t.mark.id === 'repeat-times') || (!whole && JUMP.test(t.mark.id)));
  if (!whole) {
    // An ending that has more bars starts from its next one.
    if (x.ending && !x.repeatEnd && !x.doubleEnd && next && next[0] === i && !s[i].bars[next[1]].ending) Object.assign(opens, { ending: x.ending, endings: x.endings });
    if (x.segno) opens.segno = true;
    // The coda sign to leave from closes; the one to land on opens.
    const later = s.some((y, a) => y.bars.some((b, k) => b.coda && (a > i || (a === i && k > j))));
    if (x.coda) (later ? closes : opens).coda = true;
    if (x.doubleEnd && !closes.repeatEnd) closes.doubleEnd = true;
    if (x.end) closes.end = true;
  }
  const add = (l: Sections, to: [number, number] | null, more: Partial<ChartBar>, words = '') =>
    !to || (!words && !Object.keys(more).length)
      ? l
      : at(l, to[0], (y) => ({ ...y, bars: y.bars.map((b, k) => (k === to[1] ? tidy({ ...b, ...more, ...(words ? { text: [b.text, words].filter(Boolean).join(' ') } : {}) }) : b)) }));
  const after = next && s[next[0]].bars[next[1]];
  // With no 1st ending left, the 2nd is just what comes after the repeat.
  if (x.ending === 1 && x.repeatEnd && after?.ending === Math.max(...endingsOf(x)) + 1) Object.assign(opens, { ending: undefined, endings: undefined });
  const out = add(add(s, next, opens), prev, closes, text.map((t) => t.raw).join(' '));
  return at(out, i, (sec) => {
    // A phrase loses the bar that goes, and starts from the next one if that was its first.
    const p = phraseAt(sec.bars, j);
    const phrase = p >= 0 ? dropPhraseBar(sec.bars[p].phrase!, j - p) : undefined;
    const bars = p < 0 ? sec.bars : sec.bars.map((b, k) => (k === p && p !== j ? tidy({ ...b, phrase }) : p === j && k === j + 1 && phrase ? { ...b, phrase } : b));
    return { ...sec, bars: bars.filter((_, k) => k !== j) };
  });
}
export const dropSection = (c: SongChart, i: number): SongChart =>
  moved(c, (s) => {
    let l = s;
    for (let j = s[i].bars.length - 1; j >= 0; j--) l = cut(l, i, j, true);
    return l.filter((_, k) => k !== i);
  });
/** A section's only bar takes the section with it. */
export const dropBar = (c: SongChart, i: number, j: number): SongChart => (c.sections[i].bars.length < 2 ? dropSection(c, i) : moved(c, (s) => cut(s, i, j, false)));

/** The next bar to write on, or none after the last. */
export const nextBar = (c: SongChart, i: number, j: number): [number, number] | null => near(c.sections, i, j, 1);
