/**
 * A BandWith icon (24 × 24 path data, src/app/components/icons) as the lines of
 * a PDF page: the same drawing as on screen, in the rider's stage plot.
 */
import type { DotSpec } from '../app/components/icons/geometry';

type Pt = [number, number];
const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** The curves of an SVG arc (one per quarter turn at most), from the SVG notes on elliptical arcs. */
function arcCurves([x1, y1]: Pt, rx: number, ry: number, large: boolean, sweep: boolean, [x2, y2]: Pt): [Pt, Pt, Pt][] {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const grow = Math.sqrt(Math.max(1, (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)));
  const a = rx * grow;
  const b = ry * grow;
  const den = a * a * dy * dy + b * b * dx * dx;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (a * a * b * b - den) / den));
  const cxp = (k * a * dy) / b;
  const cyp = (-k * b * dx) / a;
  const cx = cxp + (x1 + x2) / 2;
  const cy = cyp + (y1 + y2) / 2;
  const from = Math.atan2((dy - cyp) / b, (dx - cxp) / a);
  let turn = Math.atan2((-dy - cyp) / b, (-dx - cxp) / a) - from;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6));
  const step = turn / parts;
  const t = (4 / 3) * Math.tan(step / 4);
  return Array.from({ length: parts }, (_, i) => {
    const p = from + i * step;
    const q = p + step;
    const at = (u: number, v: number): Pt => [cx + a * u, cy + b * v];
    return [at(Math.cos(p) - t * Math.sin(p), Math.sin(p) + t * Math.cos(p)), at(Math.cos(q) + t * Math.sin(q), Math.sin(q) - t * Math.cos(q)), at(Math.cos(q), Math.sin(q))] as [Pt, Pt, Pt];
  });
}

/** Path data as PDF path operators; `to` turns an icon point into a page point. */
export function pathOps(d: string, to: (p: Pt) => Pt): string {
  const words = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)/gi) ?? [];
  const out: string[] = [];
  const xy = (p: Pt) => to(p).map(n).join(' ');
  let at: Pt = [0, 0];
  let start: Pt = at;
  let cmd = '';
  let i = 0;
  const num = () => Number(words[i++]);
  while (i < words.length) {
    if (/[a-z]/i.test(words[i])) cmd = words[i++];
    const rel = cmd === cmd.toLowerCase();
    const point = (): Pt => {
      const x = num();
      const y = num();
      return rel ? [at[0] + x, at[1] + y] : [x, y];
    };
    const line = (p: Pt) => {
      out.push(`${xy(p)} l`);
      at = p;
    };
    const curve = (a: Pt, b: Pt, p: Pt) => {
      out.push(`${xy(a)} ${xy(b)} ${xy(p)} c`);
      at = p;
    };
    switch (cmd.toUpperCase()) {
      case 'M':
        at = start = point();
        out.push(`${xy(at)} m`);
        cmd = rel ? 'l' : 'L';
        break;
      case 'L': line(point()); break;
      case 'H': { const x = num(); line([rel ? at[0] + x : x, at[1]]); break; }
      case 'V': { const y = num(); line([at[0], rel ? at[1] + y : y]); break; }
      case 'C': curve(point(), point(), point()); break;
      case 'Q': {
        const q = point();
        const p = point();
        const third = (a: Pt): Pt => [a[0] + (2 / 3) * (q[0] - a[0]), a[1] + (2 / 3) * (q[1] - a[1])];
        curve(third(at), third(p), p);
        break;
      }
      case 'A': {
        const [rx, ry] = [num(), num()];
        num(); // The icons never turn an ellipse.
        const large = num() === 1;
        const sweep = num() === 1;
        const p = point();
        for (const [a, b, c] of arcCurves(at, rx, ry, large, sweep, p)) curve(a, b, c);
        at = p;
        break;
      }
      case 'Z': out.push('h'); at = start; break;
      default: i++;
    }
  }
  return out.join(' ');
}

/** The icon centred on (cx, cy), `size` points wide, in one grey (0 black, 1 white). Y goes up, as on a PDF page. */
export function glyphOps(spec: DotSpec, cx: number, cy: number, size: number, gray = 0): string {
  const k = size / 24;
  const to = ([x, y]: Pt): Pt => [cx + (x - 12) * k, cy - (y - 12) * k];
  const stroke = (d: string, weight: number) => `${n(weight * k)} w ${pathOps(d, to)} S`;
  const discs = (spec.solid ?? []).map(([x, y, r]) => `${n((r * 2 + 2) * k)} w ${pathOps(`M${x} ${y}h0`, to)} S`);
  return ['q', '1 J 1 j', `${gray} G ${gray} g`, spec.d && stroke(spec.d, 2), spec.bold && stroke(spec.bold, 2 * (spec.boldScale ?? 2)), ...discs, spec.fill && `${pathOps(spec.fill, to)} f`, 'Q'].filter(Boolean).join(' ');
}
