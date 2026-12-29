/** The sheet on a canvas: the PNG, and the picture inside a PDF whose names Helvetica can't write (pdf.ts). */
import { widthOf, type Ink, type Page } from './paper';

const css = (c: Ink) => `rgb(${c.join(',')})`;
/** `snug`: no word wider than paper.ts measured it, for the names in alphabets it can only guess. */
export function paint(p: Page, scale = 2.5, snug = false): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.round(p.w * scale);
  cv.height = Math.round(p.h * scale);
  const g = cv.getContext('2d')!;
  g.scale(scale, scale);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, p.w, p.h);
  for (const o of p.ops) {
    if (o.k === 'text') {
      g.font = `${o.bold ? '700' : '400'} ${o.size}px Helvetica, Arial, sans-serif`;
      g.fillStyle = css(o.ink ?? [0, 0, 0]);
      if (snug) g.fillText(o.s, o.x, o.y, widthOf(o.s, o.size, o.bold)); else g.fillText(o.s, o.x, o.y);
      continue;
    }
    if (o.k === 'glyph') {
      g.save();
      g.translate(o.x - o.size / 2, o.y - o.size / 2);
      g.scale(o.size / 24, o.size / 24);
      g.strokeStyle = css(o.ink);
      g.setLineDash([]);
      g.lineCap = g.lineJoin = 'round';
      const line = (d: string, width: number) => { g.lineWidth = width; g.stroke(new Path2D(d)); };
      if (o.spec.d) line(o.spec.d, 2);
      if (o.spec.bold) line(o.spec.bold, 2 * (o.spec.boldScale ?? 2));
      for (const [x, y, r] of o.spec.solid ?? []) line(`M${x} ${y}h0`, r * 2 + 2);
      g.restore();
      continue;
    }
    g.beginPath();
    if (o.k === 'dot') g.arc(o.x, o.y, o.r, 0, Math.PI * 2);
    else if (o.k === 'poly') { o.at.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (o.at.length > 2) g.closePath(); }
    else if (o.r && g.roundRect) g.roundRect(o.x, o.y, o.w, o.h, o.r);
    else g.rect(o.x, o.y, o.w, o.h);
    g.setLineDash('dash' in o && o.dash ? o.dash : []);
    g.lineJoin = 'round';
    if (o.fill) { g.fillStyle = css(o.fill); g.fill(); }
    if (o.line) { g.strokeStyle = css(o.line); g.lineWidth = o.lw ?? 1; g.stroke(); }
  }
  return cv;
}
export const blobOf = (cv: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), type, quality));
