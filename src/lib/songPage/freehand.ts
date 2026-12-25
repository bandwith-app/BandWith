import { curve, thin, type Pt } from './paperMarks';

/**
 * A line drawn by hand over words, bars or notes. It is held by two of them, the first and the last it passes by (`a` and `to`).
 * Kept as "x,y,w,h;x,y x,y …": the room those two took and the line itself, from the first one's corner, one unit being its height.
 * So it grows with the text and goes with its words when they move.
 */
export interface Room { left: number; top: number; width: number; height: number }
type XY = [number, number];
const r2 = (n: number) => Math.round(n * 100) / 100;
const around = (a: Room, z: Room) => { const x = Math.min(a.left, z.left), y = Math.min(a.top, z.top); return { x, y, w: Math.max(a.left + a.width, z.left + z.width) - x, h: Math.max(a.top + a.height, z.top + z.height) - y }; };
/** Between two lines of words, a stroke belongs to the one it's under. */
const apart = (r: Room, [x, y]: XY) => Math.hypot(Math.max(r.left - x, 0, x - r.left - r.width), Math.max((r.top - y) * 2, 0, (y - r.top - r.height) * 0.6));
/** Fewer points, in px. */
export const lighter = (l: XY[]): XY[] => thin(l.map(([x, y]): Pt => ({ x: x / 1000, y: y / 1000 })), 1, 1.2).map((p) => [p.x * 1000, p.y * 1000]);
export const drawnPath = (l: XY[]) => curve(l.map(([x, y]) => ({ x: x / 1000, y: y / 1000 })), 1000);

/** Which places hold it: the first and the last it touches, or the one it's nearest to. */
export function heldBy(l: XY[], rooms: Room[], near = 14): [number, number] | null {
  if (!rooms.length || !l.length) return null;
  let from = Infinity, to = -1;
  const best = (p: XY) => rooms.reduce((b, r, i) => { const d = apart(r, p); return d < b.d ? { d, i } : b; }, { d: Infinity, i: 0 });
  const all: XY[] = []; l.forEach((p, i) => { const q = l[i - 1]; if (q) { const n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 12); for (let s = 1; s < n; s++) all.push([q[0] + ((p[0] - q[0]) * s) / n, q[1] + ((p[1] - q[1]) * s) / n]); } all.push(p); });
  let closest = { d: Infinity, i: 0 };
  for (const p of all) { const b = best(p); if (b.d < closest.d) closest = b; if (b.d <= near) { from = Math.min(from, b.i); to = Math.max(to, b.i); } }
  return to < 0 ? [closest.i, closest.i] : [from, to];
}
export function keep(l: XY[], a: Room, z: Room): string {
  const u = a.height || 1, b = around(a, z), p = (x: number, y: number) => `${r2((x - a.left) / u)},${r2((y - a.top) / u)}`;
  return `${p(b.x, b.y)},${r2(b.w / u)},${r2(b.h / u)};${lighter(l).map(([x, y]) => p(x, y)).join(' ')}`;
}
/** Back on the page, in px. It stretches a little with its words; when they part (another line, another bar) it keeps its own shape by the first. */
export function laid(d: string, a: Room, z: Room): XY[] {
  const [box, pts] = d.split(';'), [x, y, w, h] = box.split(',').map(Number), u = a.height || 1, l = (pts ?? '').split(' ').filter(Boolean).map((p) => p.split(',').map(Number) as XY);
  const b = around(a, z), sx = b.w / u / (w || 1), sy = b.h / u / (h || 1), ok = (s: number) => s > 0.6 && s < 1.7;
  return ok(sx) && ok(sy) ? l.map(([px, py]) => [b.x + (px - x) * sx * u, b.y + (py - y) * sy * u]) : l.map(([px, py]) => [a.left + px * u, a.top + py * u]);
}
/** How far a point is from the line itself. */
export const farFrom = (l: XY[], x: number, y: number) => l.reduce((best, [bx, by], i) => { const [ax, ay] = l[Math.max(0, i - 1)], n = (bx - ax) ** 2 + (by - ay) ** 2, f = n ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / n)) : 0; return Math.min(best, Math.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay))); }, Infinity);

/**
 * A few words written in an empty spot. Held by the nearest word, bar or note; `d` is where they start (left, middle), from its corner.
 * By a word or a note one unit is its height, so they grow with it. In a bar they are parts of its width and height: a bar is wider on one part than on another.
 */
export const spotFrom = ([x, y]: XY, r: Room, bar: boolean) => `${r2((x - r.left) / ((bar ? r.width : r.height) || 1))},${r2((y - r.top) / (r.height || 1))}`;
export const spotIn = (d: string, r: Room, bar: boolean): XY => { const [x, y] = d.split(',').map(Number); return [r.left + x * (bar ? r.width : r.height), r.top + y * r.height]; };
