import { curve, thin, type Pt } from './paperMarks';

/**
 * A line drawn by hand over words, bars or notes. It is held by two of them, the first and the last it passes by (`a` and `to`).
 * Kept as "x,y,w,h;x,y x,y …": the room those two took and the line itself, from the first one's corner, one unit being its height.
 * So it grows with the text and goes with its words when they move.
 */
export interface Room { left: number; top: number; width: number; height: number; /** A score's bar: the staves of notes put over a tab in this key only, top down. */ added?: Added[] }
/** `part` the part's id in the file, `at` its top and `to` the top of the tab under it, in the room; `size` from there to the last of its lines; `reach` how far over that tab is still the tab's. */
export interface Added { part: string; at: number; to: number; size: number; reach: number }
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
/** Back on the page, in px. It stretches a little with its words; when they part (another line, another bar) it keeps its own shape by the first. `oneStaff`: it went over two staves, and one of them isn't here: it is as tall as the other. */
export function laid(d: string, a: Room, z: Room, oneStaff = false): XY[] {
  const [box, pts] = d.split(';'), [x, y, w, h] = box.split(',').map(Number), u = a.height || 1, l = (pts ?? '').split(' ').filter(Boolean).map((p) => p.split(',').map(Number) as XY);
  const b = around(a, z), sx = b.w / u / (w || 1), sy = b.h / u / (h || 1), ok = (s: number) => s > 0.6 && s < 1.7;
  return ok(sx) && (ok(sy) || oneStaff) ? l.map(([px, py]) => [b.x + (px - x) * sx * u, b.y + (py - y) * sy * u]) : l.map(([px, py]) => [a.left + px * u, a.top + py * u]);
}
/** How far a point is from the line itself. */
export const farFrom = (l: XY[], x: number, y: number) => l.reduce((best, [bx, by], i) => { const [ax, ay] = l[Math.max(0, i - 1)], n = (bx - ax) ** 2 + (by - ay) ** 2, f = n ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / n)) : 0; return Math.min(best, Math.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay))); }, Infinity);

/**
 * A few words written in an empty spot. Held by the nearest word, bar or note; `d` is where they start (left, middle), from its corner.
 * By a word or a note one unit is its height, so they grow with it. In a bar they are parts of its width and height: a bar is wider on one part than on another.
 * A bar is as tall as its file has it: words by a staff stay by it when another is put between them. On one of those staves they are by the same place
 * of the tab, with their part's id after: there in the keys that have that staff, on the tab in the others.
 */
export function spotFrom([x, y]: XY, r: Room, bar: boolean): string {
  const added = (bar && r.added) || [];
  let gone = 0, down = y - r.top, on: Added | undefined;
  for (const s of added) {
    if (down < s.at - s.reach) break;
    if (down < s.to - Math.min(s.reach, (s.to - s.at - s.size) / 2)) { down = Math.min(down, s.at + s.size); on = s; break; }
    gone += s.to - s.at;
  }
  // Finer than the rest: a full score's bar is tall.
  const tall = r.height - folded(added), part = (down - gone) / (tall || 1);
  return `${r2((x - r.left) / ((bar ? r.width : r.height) || 1))},${added.length ? Math.round(part * 1e4) / 1e4 : r2(part)}${on ? `,${on.part}` : ''}`;
}
export function spotIn(d: string, r: Room, bar: boolean): XY {
  const [px, py, ...rest] = d.split(','), part = rest.join(','), added = (bar && r.added) || [];
  let down = Number(py) * (r.height - folded(added));
  // On a staff that is here too: only those over it move it down. By any other: every one put over its place does.
  const own = part ? added.findIndex((s) => s.part === part) : -1;
  if (own >= 0) down += folded(added.slice(0, own));
  else for (const s of added) { if (down < s.at - s.reach - 0.1) break; down += s.to - s.at; }
  return [r.left + Number(px) * (bar ? r.width : r.height), r.top + down];
}
const folded = (added: Added[]) => added.reduce((n, s) => n + s.to - s.at, 0);
