import React from 'react';
import type { Box, Page } from '@/lib/pages/paper';
import type { Mark } from './anchors';
import { widthOf } from './inkWidth';
import { useTextScale } from '@/lib/textScale';
import { INK_OF, UNDER_OF, WHOSE, whoseOf, type Whose } from './pencil';

/**
 * My pencil on a PDF's page or a photo. Everything is measured on the page (1000 wide), so it grows and shrinks with it.
 *
 * A mark names the file (`f`), its page in it, and how that page lay when it was written ("2t1": page 2, a quarter
 * turn to the right): "p|2t1|x,y". An admin orders the pages, crops them, makes them whiter or turns them, and
 * it stays on its spot, going round with the paper as ink does.
 */
export const U = 1000;
export interface Pt { x: number; y: number }
type Quarter = 0 | 1 | 2 | 3;
interface Rect { x: number; y: number; w: number; h: number }
/** What marks need to know of a page as it is shown. */
export interface Sheet {
  f: string;
  n: number;
  turn: Quarter;
  /** Its height over its width. */
  tall: number;
  /** The part that shows. */
  box?: Box;
}
/** A file by its own name: it is unique, and stays when the file changes folder (197) or is read through a signed link. */
export const fileKey = (ref: string): string => ref.split(/[?#]/)[0].split('/').pop() ?? ref;
/** `score`: the song's first file, whose pages name no file. */
export const sheetOf = (p: Page, score: string): Sheet => ({ f: fileKey(p.file ?? score), n: p.n, turn: p.turn ?? 0, tall: p.h / p.w, ...(p.box ? { box: p.box } : {}) });

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
const ptText = (p: Pt) => `${r4(p.x)},${r4(p.y)}`;
const read = (s: string): Pt => {
  const [x, y] = s.split(',').map(Number);
  return { x, y };
};
export const anchorOn = (s: Sheet, p: Pt) => `p|${s.n}${s.turn ? `t${s.turn}` : ''}|${ptText(p)}`;
const ANCHOR = /^p\|(\d+)(?:t([123]))?\|([\d.-]+,[\d.-]+)$/;

/** Turned with its page, quarters to the right. */
export const turned = (p: Pt, d: Quarter): Pt => (d === 0 ? p : turned({ x: 1 - p.y, y: p.x }, (d - 1) as Quarter));
const back = (p: Pt, d: Quarter) => turned(p, ((4 - d) % 4) as Quarter);
/** How far the page was turned since the mark was written on it; null: it is on another page. */
export function turnsTo(m: Mark, s: Sheet): Quarter | null {
  const o = ANCHOR.exec(m.a);
  return !o || m.f !== s.f || Number(o[1]) !== s.n ? null : (((s.turn - Number(o[2] ?? 0) + 4) % 4) as Quarter);
}
/** The page's height over its width, as it lay then. */
const tallThen = (s: Sheet, d: Quarter) => (d % 2 ? 1 / s.tall : s.tall);
const startOf = (m: Mark): Pt => read(ANCHOR.exec(m.a)?.[3] ?? '0,0');
/** Where a mark starts on the page as it lies now. */
export const placed = (m: Mark, s: Sheet): Pt | null => {
  const d = turnsTo(m, s);
  return d === null ? null : turned(startOf(m), d);
};
/** On pages that aren't among these. */
export const lostOn = <M extends Mark>(marks: M[], sheets: Sheet[]): M[] => marks.filter((m) => m.a.startsWith('p|') && !sheets.some((s) => turnsTo(m, s) !== null));
/** What shows of the page, left to right, as it lay then, in its units. */
interface Edges { l: number; r: number }
const edgesOf = (s: Sheet, d: Quarter): Edges => {
  if (!s.box) return { l: 0, r: U };
  const [x, y, w, h] = s.box;
  const xs = [back({ x, y }, d).x, back({ x: x + w, y: y + h }, d).x];
  return { l: Math.min(...xs) * U, r: Math.max(...xs) * U };
};

/** Tools pulled from one point to another; the others sit on one. */
export const PULLED = ['marker', 'circle', 'louder', 'softer', 'draw'];
const SIZE: Record<string, [number, number]> = { marker: [90, 36], circle: [76, 60], louder: [100, 20], softer: [100, 20], breath: [24, 31], stop: [28, 32], hold: [46, 27] };
const INK: Record<string, [number, number, string]> = {
  breath: [12, 14, 'M1.5 3.5C3 6 4 9 5 12.5C6.5 8 8.5 4 11 1.5'],
  stop: [14, 16, 'M2 14.5L6.5 1.5M8 14.5L12.5 1.5'],
  circle: [100, 40, 'M58 3C24 0 3 9 2 21C1 34 30 39 58 37C86 35 99 27 97 17C95 7 70 1 40 5'],
  hold: [22, 13, 'M1.5 11.5C2 5 6 1.5 11 1.5C16 1.5 20 5 20.5 11.5M11 9.6L11 10.2'],
  louder: [40, 10, 'M39 1.2C26 2.6 13 4 1.5 5.2C14 6.4 27 7.6 39 9'],
  softer: [40, 10, 'M1 1.2C14 2.6 27 4 38.5 5.2C26 6.4 13 7.6 1 9'],
};
const TEXT = 33;
const isHairpin = (k: string) => k === 'louder' || k === 'softer';
const line = (m: Mark): Pt[] => (m.d ?? '').split(' ').filter(Boolean).map(read);

/** Where a mark is, in page units, on its page as it lay when it was written. `tall`: that page's height over its width. */
export function boxOf(m: Mark, tall: number, e: Edges = { l: 0, r: U }): Rect {
  const H = U * tall;
  const a = startOf(m);
  const [x, y] = [a.x * U, a.y * H];
  if (m.k === 'draw') {
    const l = line(m);
    const [xs, ys] = [l.map((p) => p.x * U), l.map((p) => p.y * H)];
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    return { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top };
  }
  if (m.k === 'text') {
    const w = widthOf(TEXT)(m.t ?? '') + 6;
    return { x: Math.max(e.l, Math.min(x, e.r - w)), y: y - 28, w, h: 40 };
  }
  const [w, h] = SIZE[m.k] ?? [0, 0];
  if (!m.to) return { x: x - w / 2, y: y - h / 2, w, h };
  const b = read(m.to);
  const [bx, by] = [b.x * U, b.y * H];
  if (isHairpin(m.k)) return { x: Math.min(x, bx), y: y - h / 2, w: Math.max(48, Math.abs(bx - x)), h };
  // As tall as it was pulled, never thinner than a line of words.
  const wide = Math.max(m.k === 'circle' ? 40 : 24, Math.abs(bx - x));
  const high = Math.max(m.k === 'circle' ? 40 : h, Math.abs(by - y));
  return { x: (x + bx) / 2 - wide / 2, y: (y + by) / 2 - high / 2, w: wide, h: high };
}

/** Where words stand on the page as it lies now: a long line near the edge is moved in. */
export function shownAt(m: Mark, s: Sheet): Pt | null {
  const d = turnsTo(m, s);
  if (d === null) return null;
  const tall = tallThen(s, d);
  const b = boxOf(m, tall, edgesOf(s, d));
  return turned({ x: b.x / U, y: (b.y + 28) / (U * tall) }, d);
}

/** How far a point of the page as it lies now is from a mark, in its units now; Infinity: it is on another page. */
function distance(m: Mark, s: Sheet, p: Pt): number {
  const d = turnsTo(m, s);
  if (d === null) return Infinity;
  const tall = tallThen(s, d);
  const at = back(p, d);
  const [x, y] = [at.x * U, at.y * U * tall];
  // A page lying on its side then was measured on its other edge.
  const unit = d % 2 ? s.tall : 1;
  if (m.k === 'draw') {
    const l = line(m);
    return (
      unit *
      l.reduce((best, q, i) => {
        const z = l[Math.max(0, i - 1)];
        const [ax, ay, bx, by] = [z.x * U, z.y * U * tall, q.x * U, q.y * U * tall];
        const n = (bx - ax) ** 2 + (by - ay) ** 2;
        const f = n ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / n)) : 0;
        return Math.min(best, Math.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay)));
      }, Infinity)
    );
  }
  const b = boxOf(m, tall, edgesOf(s, d));
  return unit * Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
}
const area = (m: Mark, s: Sheet) => {
  if (m.k === 'draw') return 0;
  const b = boxOf(m, tallThen(s, turnsTo(m, s) ?? 0));
  return m.k === 'marker' ? 1e9 : b.w * b.h;
};

/** The eraser on a point. A tap: the nearest and smallest. Pulled: whatever it goes over. `px`: page units in a pixel. */
export function rubbed<M extends Mark>(marks: M[], s: Sheet, p: Pt, px: number, tap: boolean): M[] {
  const near = marks.map((m) => ({ m, n: distance(m, s, p) / px })).filter((h) => h.n <= (tap ? 22 : 7));
  if (!tap) return near.map((h) => h.m);
  near.sort((a, b) => Math.max(0, a.n - 8) - Math.max(0, b.n - 8) || area(a.m, s) - area(b.m, s));
  return near.slice(0, 1).map((h) => h.m);
}
/** Words already written under a finger. */
export const textUnderFinger = <M extends Mark>(marks: M[], s: Sheet, p: Pt, px: number): M | null =>
  marks.filter((m) => m.k === 'text').map((m) => ({ m, n: distance(m, s, p) / px })).filter((h) => h.n < 12).sort((a, b) => a.n - b.n)[0]?.m ?? null;

/** The mark a tool makes, from one point to another (null: a tap). */
export const markOn = (s: Sheet, k: string, from: Pt, to: Pt | null, color?: string): Mark => ({ a: anchorOn(s, from), k, f: s.f, ...(to ? { to: ptText(to) } : {}), ...(k === 'marker' && color ? { t: color } : {}) });
const inside = (a: Rect, b: Rect) => a.x >= b.x - 4 && a.y >= b.y - 4 && a.x + a.w <= b.x + b.w + 4 && a.y + a.h <= b.y + b.h + 4;
/** A tool used on a page. A tap on its own mark rubs it out; a pull always writes. */
export function applyOnPaper<M extends Mark>(all: M[], s: Sheet, k: string, from: Pt, to: Pt | null, px: number, color?: string): M[] {
  if (!to) {
    const mine = all.filter((m) => m.k === k && (k !== 'marker' || (m.t ?? 'y') === (color ?? 'y')));
    const [gone] = mine.map((m) => ({ m, n: distance(m, s, from) / px })).filter((h) => h.n <= (k === 'marker' ? 3 : 12)).sort((a, b) => a.n - b.n);
    if (gone) return all.filter((m) => m !== gone.m);
  }
  const m = markOn(s, k, from, to, color) as M;
  const b = boxOf(m, s.tall);
  // A highlight pulled over others takes their place.
  return [...all.filter((o) => !(k === 'marker' && o.k === k && turnsTo(o, s) === 0 && inside(boxOf(o, s.tall), b))), m];
}
/** A line drawn by hand, light enough for the server (334: 16 KB a mark). */
const LINE_MAX = 12_000;
export function drawOnPaper<M extends Mark>(all: M[], s: Sheet, l: Pt[]): M[] {
  let d = '';
  for (let e = 1.6; ; e *= 2) {
    d = thin(l, s.tall, e).map(ptText).join(' ');
    if (d.length <= LINE_MAX || e > U) break;
  }
  return [...all, { a: anchorOn(s, l[0]), k: 'draw', f: s.f, d } as M];
}

/** A finger's line with fewer points: what falls within a hair of the straight way is left out. */
export function thin(l: Pt[], tall: number, e = 1.6): Pt[] {
  if (l.length < 3) return l;
  const [a, z] = [l[0], l[l.length - 1]];
  const [dx, dy] = [(z.x - a.x) * U, (z.y - a.y) * U * tall];
  const n = Math.hypot(dx, dy);
  let far = 0;
  let at = 0;
  l.forEach((p, i) => {
    const [px, py] = [(p.x - a.x) * U, (p.y - a.y) * U * tall];
    const d = n ? Math.abs(px * dy - py * dx) / n : Math.hypot(px, py);
    if (d > far) {
      far = d;
      at = i;
    }
  });
  return far <= e || !at ? [a, z] : [...thin(l.slice(0, at + 1), tall, e).slice(0, -1), ...thin(l.slice(at), tall, e)];
}
export const curve = (l: Pt[], H: number) => {
  const p = l.map((q) => [q.x * U, q.y * H]);
  if (p.length < 3) return `M${p.map((q) => q.join(' ')).join('L')}`;
  let d = `M${p[0].join(' ')}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = p[i];
    const [nx, ny] = p[i + 1];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }
  return `${d}L${p[p.length - 1].join(' ')}`;
};

/** The drawn shape at its own size: the line keeps its thickness. */
const fitted = ([w, h, d]: [number, number, string], b: Rect) => {
  let i = 0;
  return d.replace(/-?\d+(?:\.\d+)?/g, (n) => `${(i++ % 2 ? b.y + (Number(n) * b.h) / h : b.x + (Number(n) * b.w) / w).toFixed(1)} `).replace(/ +/g, ' ');
};
/** From the page as it lay then to the page as it lies now. */
const TURN: Record<Quarter, (H: number) => string | undefined> = {
  0: () => undefined,
  1: (H) => `matrix(0 1 -1 0 ${H} 0)`,
  2: (H) => `matrix(-1 0 0 -1 ${U} ${H})`,
  3: () => `matrix(0 -1 1 0 0 ${U})`,
};
/** Printed paper is white in any theme, or black when asked ("Dark pages"): the pencil's colors follow the paper. */
const LIGHT = { '--accent-personal-ink': '#C2004E', '--accent-rehearsal-ink': '#0147FF', '--accent-unsent-ink': '#5A5958' };
const DARK = { '--accent-personal-ink': '#FF4D8F', '--accent-rehearsal-ink': '#6F95FF', '--accent-unsent-ink': '#ADADAD', '--marker-y': '#6b5a00', '--marker-b': '#0d4f78', '--marker-v': '#5a3a8c' };
export const inkOn = (dark: boolean) => (dark ? DARK : LIGHT) as React.CSSProperties;

/**
 * Words written on the paper are as big as the page has them: the phone's text size reaches into a drawing too,
 * so they are measured as drawn and brought back. Their line is as long as the words, whatever the device does.
 */
const PaperWords: React.FC<{ b: Rect; text?: string; line?: React.SVGProps<SVGLineElement> }> = ({ b, text, line }) => {
  const ref = React.useRef<SVGTextElement>(null);
  const [drawn, setDrawn] = React.useState(0);
  // Told when the text size changes, to measure again.
  useTextScale();
  const measure = () => setDrawn(ref.current?.getComputedTextLength?.() ?? 0);
  React.useLayoutEffect(measure);
  // Measured again when their font arrives after them.
  React.useEffect(() => {
    const fonts = document.fonts as FontFaceSet | undefined;
    fonts?.addEventListener?.('loadingdone', measure);
    return () => fonts?.removeEventListener?.('loadingdone', measure);
  }, []);
  const want = b.w - 6;
  const k = drawn > want * 1.02 ? want / drawn : 1;
  const [x, y] = [b.x, b.y + 28];
  return (
    <>
      <text ref={ref} data-mark="text" x={x} y={y} fontSize={TEXT} fontWeight={600} fontStyle="italic" fill="currentColor" stroke="none" transform={k < 1 ? `translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})` : undefined}>{text}</text>
      {line && <line {...line} x1={b.x} x2={b.x + Math.max(b.w, drawn * k)} />}
    </>
  );
};

/** The marks of one page, laid over it whole (its cropped margins too). */
export const PaperInk: React.FC<{ marks: (Mark & { band?: true; unsent?: true })[]; sheet: Sheet; dark?: boolean }> = ({ marks, sheet, dark = false }) => {
  // Whose they are: the color and the line under them (pencil.ts), here as on the words; highlights keep their own color.
  const layer = (d: Quarter, high: boolean, whose: Whose) => {
    const under = UNDER_OF[whose];
    const mine = marks.filter((m) => turnsTo(m, sheet) === d && whoseOf(m) === whose && (high ? m.k === 'marker' : m.k !== 'marker' || under));
    if (!mine.length) return null;
    const tall = tallThen(sheet, d);
    const H = U * tall;
    const edges = edgesOf(sheet, d);
    return (
      <svg
        key={`${high} ${whose} ${d}`}
        data-band-ink={whose === 'band' && !high ? '' : undefined}
        data-unsent-ink={whose === 'unsent' && !high ? '' : undefined}
        aria-hidden
        viewBox={d % 2 ? `0 0 ${H} ${U}` : `0 0 ${U} ${H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={high ? { mixBlendMode: dark ? 'screen' : 'multiply' } : { color: INK_OF[whose], overflow: 'visible' }}
        fill="none"
        stroke={high ? 'none' : 'currentColor'}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform={TURN[d](H)}>
          {mine.map((m, i) => {
            if (high) {
              const b = boxOf(m, tall, edges);
              return <rect key={i} data-mark="marker" x={b.x} y={b.y} width={b.w} height={b.h} rx={8} style={{ fill: `var(--marker-${['y', 'b', 'v'].includes(m.t ?? '') ? m.t : 'y'})` }} />;
            }
            const b = boxOf(m, tall, edges);
            const at = b.y + b.h + (m.k === 'draw' ? 14 : 3);
            const rule = under ? { [`data-${whose}-line`]: '', x1: b.x, x2: b.x + b.w, y1: at, y2: at, strokeWidth: 6, strokeLinecap: 'butt' as const, strokeDasharray: under === 'dashed' ? '12 9' : undefined } : undefined;
            if (m.k === 'text') return <PaperWords key={i} b={b} text={m.t} line={rule} />;
            return (
              <React.Fragment key={i}>
                {m.k === 'draw' ? (
                  <path data-mark="draw" d={curve(line(m), H)} />
                ) : m.k !== 'marker' && INK[m.k] ? (
                  <path data-mark={m.k} d={fitted(INK[m.k]!, b)} />
                ) : null}
                {rule && <line {...rule} />}
              </React.Fragment>
            );
          })}
        </g>
      </svg>
    );
  };
  if (!marks.length) return null;
  return (
    <span className="contents" style={inkOn(dark)}>
      {([0, 1, 2, 3] as const).flatMap((d) => WHOSE.map((w) => layer(d, true, w)))}
      {([0, 1, 2, 3] as const).flatMap((d) => WHOSE.map((w) => layer(d, false, w)))}
    </span>
  );
};
