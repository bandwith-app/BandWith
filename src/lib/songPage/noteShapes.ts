import type { Place } from './anchors';

/** A note's place on the page, in its px: the heads, the five lines, the note with its stem. */
export interface NoteSpot extends Place { r: DOMRect; x: number; w: number; y: number; h: number; lines: [number, number]; ink: [number, number] }
export interface Rect { left: number; top: number; right: number; bottom: number }
export interface Shape { x: number; y: number; w: number; h: number; /** A hairpin's opening at its two ends, 0 to 1. */ open?: [number, number] }
const staffOf = (a: string) => a.match(/s\d+\+?$/)?.[0] ?? '';

/** The notes from one to another, line by line. */
export function rowsOf(notes: NoteSpot[], from: number, to: number): NoteSpot[][] {
  const out: NoteSpot[][] = [], staff = staffOf(notes[from].a);
  for (const n of notes.slice(from, to + 1)) { if (staffOf(n.a) !== staff) continue; const l = out[out.length - 1]; if (l && Math.abs(l[0].lines[0] - n.lines[0]) < 3) l.push(n); else out.push([n]); }
  return out;
}
const hits = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const box = (x: number, y: number, w: number, h: number): Rect => ({ left: x, top: y, right: x + w, bottom: y + h });

/** Where a mark goes, as on paper: breath after the note, hold and words above, hairpins below, clear of what is printed. */
export function shapesOf(k: string, notes: NoteSpot[], from: number, to: number, printed: Rect[], width: number, text = ''): Shape[] {
  const rows = rowsOf(notes, from, to), total = rows.reduce((n, r) => n + r[r.length - 1].x + r[r.length - 1].w - r[0].x, 0); let done = 0;
  const sameRow = (n: NoteSpot, x: number, w: number) => notes.filter((o) => Math.abs(o.lines[0] - n.lines[0]) < 3 && o.x < x + w && o.x + o.w > x);
  return rows.map((row) => {
    const a = row[0], z = row[row.length - 1], x = a.x, w = z.x + z.w - a.x, top = Math.min(...row.map((n) => n.y)), bottom = Math.max(...row.map((n) => n.y + n.h)), [l0, l1] = a.lines;
    if (k === 'marker') { const y = Math.min(l0, top) - 3; return { x: x - 4, y, w: w + 8, h: Math.max(l1, bottom) + 3 - y }; }
    if (k === 'circle') return { x: x - 6, y: top - 6, w: w + 12, h: bottom - top + 12 };
    if (k === 'breath' || k === 'stop') return { x: Math.min(x + w + 4, width - 11), y: l0 - 13, w: 11, h: 14 };
    if (k === 'hold' || k === 'text') {
      const mw = k === 'hold' ? 20 : text.length * 7.8 + 2, mh = k === 'hold' ? 11 : 18; let mx = k === 'hold' ? x + w / 2 - 10 : Math.max(0, Math.min(x - 2, width - mw));
      const high = (at: number) => Math.min(l0, ...sameRow(a, at, mw).map((n) => n.ink[0])) - mh - 3; let y = high(mx);
      const inWay = (at: number, yy: number) => printed.find((p) => hits(box(at, yy, mw, mh), p));
      const p = inWay(mx, y); if (p && k === 'text') { const right = p.right + 4; if (right - mx < 48 && right + mw <= width && !inWay(right, high(right))) { mx = right; y = high(right); } }
      for (let i = 0; i < 4; i++) { const q = inWay(mx, y); if (!q) break; y = q.top - mh - 1; }
      return { x: mx, y, w: mw, h: mh };
    }
    const hw = Math.max(w, 36), under = Math.max(l1, ...sameRow(a, x, hw).map((n) => n.ink[1])) + 3, next = Math.min(Infinity, ...printed.filter((p) => p.top > l1 && p.left < x + hw && p.right > x).map((p) => p.top)), g0 = done / total; done += w; const g1 = Math.min(1, done / total);
    return { x: Math.min(x, width - hw), y: Math.max(l1 + 1, Math.min(under, next - 9)), w: hw, h: 8, open: k === 'louder' ? [g0, g1] : [1 - g0, 1 - g1] };
  });
}
