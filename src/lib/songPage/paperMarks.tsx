import React from 'react';
import type { Mark } from './anchors';

/** Pencil on a PDF's page or a photo. Everything is measured on the page (1000 wide), so it grows and shrinks with it. */
export const U = 1000;
export interface Pt { x: number; y: number }
interface Box { x: number; y: number; w: number; h: number }
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
export const pageOf = (a: string) => a.split('|')[1];
export const anchorOn = (page: string, p: Pt) => `p|${page}|${r4(p.x)},${r4(p.y)}`;
export const ptText = (p: Pt) => `${r4(p.x)},${r4(p.y)}`;
const read = (s: string): Pt => { const [x, y] = s.split(',').map(Number); return { x, y }; };
/** Tools pulled from one point to another; the others sit on one. */
export const PULLED = ['marker', 'circle', 'louder', 'softer', 'draw'];
const SIZE: Record<string, [number, number]> = { marker: [90, 36], circle: [76, 60], louder: [100, 20], softer: [100, 20], breath: [24, 31], stop: [28, 32], hold: [46, 27] };
const INK: Record<string, [number, number, string]> = {
  breath: [12, 14, 'M1.5 3.5C3 6 4 9 5 12.5C6.5 8 8.5 4 11 1.5'], stop: [14, 16, 'M2 14.5L6.5 1.5M8 14.5L12.5 1.5'], circle: [100, 40, 'M58 3C24 0 3 9 2 21C1 34 30 39 58 37C86 35 99 27 97 17C95 7 70 1 40 5'],
  hold: [22, 13, 'M1.5 11.5C2 5 6 1.5 11 1.5C16 1.5 20 5 20.5 11.5M11 9.6L11 10.2'], louder: [40, 10, 'M39 1.2C26 2.6 13 4 1.5 5.2C14 6.4 27 7.6 39 9'], softer: [40, 10, 'M1 1.2C14 2.6 27 4 38.5 5.2C26 6.4 13 7.6 1 9'],
};
const line = (m: Mark): Pt[] => (m.d ?? '').split(' ').filter(Boolean).map(read);
/** Where a mark is, in page units. `tall`: the page's height over its width. */
export function boxOf(m: Mark, tall: number, right = U): Box {
  const a = read(m.a.split('|')[2]), H = U * tall, x = a.x * U, y = a.y * H;
  if (m.k === 'draw') { const l = line(m), xs = l.map((p) => p.x * U), ys = l.map((p) => p.y * H), l0 = Math.min(...xs), t = Math.min(...ys); return { x: l0, y: t, w: Math.max(...xs) - l0, h: Math.max(...ys) - t }; }
  if (m.k === 'text') { const w = (m.t ?? '').length * 17 + 6; return { x: Math.max(0, Math.min(x, right - w)), y: y - 28, w, h: 40 }; }
  const [w, h] = SIZE[m.k], b = m.to ? read(m.to) : null;
  if (!b) return { x: x - w / 2, y: y - h / 2, w, h };
  const bx = b.x * U, by = b.y * H;
  if (/er$/.test(m.k) && m.k !== 'marker') { const l = Math.min(x, bx), n = Math.max(48, Math.abs(bx - x)); return { x: l, y: y - h / 2, w: n, h }; }
  // As tall as it was pulled, never thinner than a line of words.
  const n = Math.max(m.k === 'circle' ? 40 : 24, Math.abs(bx - x)), t = Math.max(m.k === 'circle' ? 40 : h, Math.abs(by - y)); return { x: Math.min((x + bx) / 2 - n / 2), y: (y + by) / 2 - t / 2, w: n, h: t };
}
/** The mark of this tool under a point, to rub it out. */
export function hit<M extends Mark>(marks: M[], page: string, k: string, p: Pt, tall: number, t?: string, right = U): M | null {
  const x = p.x * U, y = p.y * U * tall, near = 26;
  for (const m of [...marks].reverse()) {
    if (m.k !== k || pageOf(m.a) !== page || (k === 'marker' && m.t !== t)) continue;
    if (k === 'draw') { const l = line(m); if (l.some((q, i) => { const z = l[Math.max(0, i - 1)], ax = z.x * U, ay = z.y * U * tall, bx = q.x * U, by = q.y * U * tall, n = (bx - ax) ** 2 + (by - ay) ** 2, f = n ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / n)) : 0; return Math.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay)) < near; })) return m; continue; }
    const b = boxOf(m, tall, right), a = k === 'marker' ? 6 : near; if (x > b.x - a && x < b.x + b.w + a && y > b.y - a && y < b.y + b.h + a) return m;
  }
  return null;
}
/** A finger's line with fewer points: what falls within a hair of the straight way is left out. */
export function thin(l: Pt[], tall: number, e = 1.6): Pt[] {
  if (l.length < 3) return l;
  const a = l[0], z = l[l.length - 1], dx = (z.x - a.x) * U, dy = (z.y - a.y) * U * tall, n = Math.hypot(dx, dy); let far = 0, at = 0;
  l.forEach((p, i) => { const px = (p.x - a.x) * U, py = (p.y - a.y) * U * tall, d = n ? Math.abs(px * dy - py * dx) / n : Math.hypot(px, py); if (d > far) { far = d; at = i; } });
  return far <= e || !at ? [a, z] : [...thin(l.slice(0, at + 1), tall, e).slice(0, -1), ...thin(l.slice(at), tall, e)];
}
export const curve = (l: Pt[], H: number) => { const p = l.map((q) => [q.x * U, q.y * H]); if (p.length < 3) return `M${p.map((q) => q.join(' ')).join('L')}`; let d = `M${p[0].join(' ')}`; for (let i = 1; i < p.length - 1; i++) { const [x, y] = p[i], [nx, ny] = p[i + 1]; d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`; } return `${d}L${p[p.length - 1].join(' ')}`; };

/** The drawn shape at its own size: the line keeps its thickness. */
const fitted = ([w, h, d]: [number, number, string], b: Box) => { let i = 0; return d.replace(/-?\d+(?:\.\d+)?/g, (n) => (i++ % 2 ? b.y + (Number(n) * b.h) / h : b.x + (Number(n) * b.w) / w).toFixed(1) + ' ').replace(/ +/g, ' '); };
/** Printed paper is white in any theme, or black when asked: the pencil's colours follow the paper. */
const LIGHT = { '--accent-personal-ink': '#C2004E', '--marker-y': '#ffe45c', '--marker-b': '#a5dcff', '--marker-v': '#dcc4ff' }, DARK = { '--accent-personal-ink': '#FF4D8F', '--marker-y': '#6b5a00', '--marker-b': '#0d4f78', '--marker-v': '#5a3a8c' };
export const PaperInk: React.FC<{ marks: Mark[]; tall: number; right: number; dark: boolean }> = ({ marks, tall, right, dark }) => {
  if (!marks.length) return null;
  const H = U * tall, svg = 'absolute inset-0 w-full h-full pointer-events-none', view = `0 0 ${U} ${H}`, high = marks.filter((m) => m.k === 'marker'), rest = marks.filter((m) => m.k !== 'marker');
  return (
    <span className="contents" style={(dark ? DARK : LIGHT) as React.CSSProperties}>
      {high.length > 0 && <svg aria-hidden viewBox={view} className={svg} style={{ mixBlendMode: dark ? 'screen' : 'multiply' }}>{high.map((m, i) => { const b = boxOf(m, tall); return <rect key={i} data-mark="marker" x={b.x} y={b.y} width={b.w} height={b.h} rx={8} style={{ fill: `var(--marker-${m.t ?? 'y'})` }} />; })}</svg>}
      {rest.length > 0 && <svg aria-hidden viewBox={view} className={svg} style={{ color: 'var(--accent-personal-ink)', overflow: 'visible' }} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {rest.map((m, i) => {
          if (m.k === 'draw') return <path key={i} data-mark="draw" d={curve(line(m), H)} strokeWidth={5} />;
          const b = boxOf(m, tall, right); if (m.k === 'text') return <text key={i} data-mark="text" x={b.x} y={b.y + 28} fontSize={33} fontWeight={600} fontStyle="italic" fill="currentColor" stroke="none">{m.t}</text>;
          return <path key={i} data-mark={m.k} d={fitted(INK[m.k], b)} strokeWidth={5} />;
        })}</svg>}
    </span>
  );
};
