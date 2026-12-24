/**
 * One sheet of paper with the stage, the input list, the monitor mixes and the
 * notes, as a list of shapes and words in points. pdf.ts writes them in a PDF
 * and paint.ts on a canvas (the PNG), so the two always look the same.
 * Everything fits on one page: the stage gives way to the lists.
 */
import { codeOf, lengthOf, mixes, mixNumber, RISER, type PlotSheet, type PlotThing, type Say } from './model';

export type Ink = [r: number, g: number, b: number];
export type Op =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: Ink; line?: Ink; lw?: number; dash?: number[] }
  | { k: 'dot'; x: number; y: number; r: number; fill?: Ink; line?: Ink; lw?: number }
  | { k: 'poly'; at: [number, number][]; fill?: Ink; line?: Ink; lw?: number; dash?: number[] }
  | { k: 'text'; x: number; y: number; s: string; size: number; bold?: boolean; ink?: Ink };
export type Page = { w: number; h: number; title: string; ops: Op[] };

export const LETTER = { w: 612, h: 792 }, A4 = { w: 595, h: 842 };
const BLACK: Ink = [0, 0, 0], WHITE: Ink = [255, 255, 255], GREY: Ink = [90, 88, 86], HAIR: Ink = [200, 198, 195], PALE: Ink = [242, 240, 237], LIME: Ink = [213, 251, 70];

/* Helvetica's own widths (thousandths of the size), space to ~: the PDF measures with them; Arial has the same. */
const W = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const B = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const OTHER: Record<string, number> = { '·': 278, '’': 278, '‘': 278, '“': 500, '”': 500, '—': 1000, '…': 1000, '•': 350, '°': 400, '\u20ac': 556 };
export function widthOf(s: string, size: number, bold = false): number {
  let n = 0;
  for (const c of s) {
    const base = c.normalize('NFD').charCodeAt(0);
    n += OTHER[c] ?? (base >= 32 && base < 127 ? (bold ? B : W)[base - 32] : (c.codePointAt(0) ?? 0) > 0x2e7f ? 1000 : 600);
  }
  return (n * size) / 1000;
}
/** Words cut to a width: first a little smaller, then with an ellipsis. */
export function fit(s: string, size: number, max: number, bold = false, least = 0.8): { s: string; size: number } {
  const w = widthOf(s, size, bold);
  if (w <= max) return { s, size };
  const small = Math.max(size * least, (size * max) / w - 0.01);
  if (widthOf(s, small, bold) <= max) return { s, size: small };
  const c = [...s];
  while (c.length > 1 && widthOf(`${c.join('')}…`, small, bold) > max) c.pop();
  return { s: `${c.join('').trimEnd()}…`, size: small };
}
/** Lines no wider than `max`; a word longer than a line is broken. */
export function wrap(s: string, size: number, max: number): string[] {
  return s.split('\n').flatMap((par) => {
    const out: string[] = [];
    let row = '';
    for (const word of par.split(/ +/)) {
      let w = word;
      if (row && widthOf(`${row} ${w}`, size) > max) { out.push(row); row = ''; }
      while (widthOf(w, size) > max) { let n = [...w].length; while (n > 1 && widthOf([...w].slice(0, n).join(''), size) > max) n--; out.push([...w].slice(0, n).join('')); w = [...w].slice(n).join(''); }
      row = row ? `${row} ${w}` : w;
    }
    return [...out, row];
  });
}

/** "24 × 16 ft", "7,5 × 5 m". */
export function stageSize(s: PlotSheet, metric: boolean, locale: string, say: Say) {
  const f = (cm: number) => lengthOf(cm, metric).toLocaleString(locale, { maximumFractionDigits: 1 });
  return `${f(s.width)} × ${f(s.depth)} ${say('ft')}`;
}

export function sheetPage(s: PlotSheet, say: Say, o: { metric: boolean; locale: string }): Page {
  const { w, h } = o.metric ? A4 : LETTER, m = 40, inner = w - m * 2;
  const ops: Op[] = [];
  const text = (str: string, x: number, y: number, size: number, p: { bold?: boolean; ink?: Ink; max?: number; least?: number; align?: 'mid' | 'end' } = {}) => {
    if (!str) return;
    const f = p.max ? fit(str, size, p.max, p.bold, p.least) : { s: str, size };
    const tw = p.align ? widthOf(f.s, f.size, p.bold) : 0;
    ops.push({ k: 'text', x: p.align === 'mid' ? x - tw / 2 : p.align === 'end' ? x - tw : x, y, s: f.s, size: f.size, bold: p.bold, ink: p.ink });
  };
  const rule = (x: number, y: number, len: number, ink: Ink = HAIR, lw = 0.6) => ops.push({ k: 'poly', at: [[x, y], [x + len, y]], line: ink, lw });

  // Who it is and who to call.
  let y = m + 20;
  const side = s.contact ? 190 : 0;
  text(s.band || say('Stage plot'), m, y, 26, { bold: true, max: inner - side - (side ? 16 : 0), least: 0.5 });
  if (s.contact) { text(say('Contact'), w - m, m + 7, 8, { ink: GREY, align: 'end' }); text(s.contact, w - m, y, 11, { bold: true, max: side, align: 'end' }); }
  const under = [s.band ? say('Stage plot') : '', s.event].filter(Boolean).join(' · ');
  if (under) { y += 17; text(under, m, y, 11, { ink: GREY, max: inner }); }
  y += 16;

  // The two columns under the stage decide how tall it can be.
  const mx = mixes(s), notes = s.notes.trim();
  const cols = s.inputs.length > 22 ? 2 : 1, right = mx.length || notes ? inner * (cols > 1 ? 0.38 : 0.47) : 0, left = inner - (right ? right + 24 : 0);
  const lines = notes ? wrap(notes, 9, right) : [];
  const HEAD = 30, rows = Math.ceil(s.inputs.length / cols);
  const rightNeed = (mx.length ? HEAD + mx.length * 15 : 0) + (mx.length && notes ? 16 : 0) + (notes ? 20 + lines.length * 12 : 0);
  const leftNeed = s.inputs.length ? HEAD + rows * 15 : 0;
  const need = Math.max(leftNeed, rightNeed), foot = 38;
  const room = Math.max(170, h - m - y - foot - need);
  let sw = inner, sh = (inner * s.depth) / s.width;
  if (sh > room) { sh = room; sw = (sh * s.width) / s.depth; }
  const sx = m + (inner - sw) / 2, sy = y;
  ops.push({ k: 'rect', x: sx, y: sy, w: sw, h: sh, r: 8, line: BLACK, lw: 1 });
  drawStage(ops, s, say, o, sx, sy, sw, sh, text);
  y = sy + sh + 14;
  text(say('Audience'), w / 2, y, 9, { bold: true, align: 'mid' });
  text(stageSize(s, o.metric, o.locale, say), sx + sw, y, 9, { ink: GREY, align: 'end' });
  y += foot - 14;

  // Input list: one column, or two when there are many channels.
  const free = h - m - y, rh = need ? Math.min(15, 15 * (free / need)) : 15, k = rh / 15;
  if (s.inputs.length) {
    const cw = (left - (cols - 1) * 16) / cols;
    text(say('Input list'), m, y, 12, { bold: true });
    for (let c = 0; c < cols; c++) {
      const x = m + c * (cw + 16), src = x + 22, mic = x + cw * (cols > 1 ? 0.62 : 0.58);
      let ry = y + HEAD * k - 13 * k + 3;
      text(say('Ch'), x, ry, 7, { ink: GREY }); text(say('Source'), src, ry, 7, { ink: GREY }); text(say('Mic / DI'), mic, ry, 7, { ink: GREY });
      ry += 4 * k; rule(x, ry, cw, BLACK, 0.8);
      s.inputs.slice(c * rows, (c + 1) * rows).forEach((ch, i) => {
        const base = ry + rh * (i + 1) - 4.5 * k;
        text(String(c * rows + i + 1), x, base, 9 * k, { ink: GREY });
        text(ch.source, src, base, 9.5 * k, { bold: true, max: mic - src - 6 });
        text(ch.mic, mic, base, 9 * k, { max: x + cw - mic });
        rule(x, ry + rh * (i + 1), cw);
      });
    }
  }
  if (right) {
    const x = w - m - right;
    let ry = y;
    if (mx.length) {
      text(say('Monitor mixes'), x, ry, 12, { bold: true });
      ry += HEAD * k - 13 * k + 3;
      text(say('Mix'), x, ry, 7, { ink: GREY }); text(say('Who hears it'), x + 22, ry, 7, { ink: GREY });
      ry += 4 * k; rule(x, ry, right, BLACK, 0.8);
      mx.forEach((i, n) => {
        const base = ry + rh * (n + 1) - 4.5 * k, kind = i.kind === 'iem' ? say('In-ears') : say('Wedge');
        text(String(n + 1), x, base, 9 * k, { ink: GREY });
        text(i.who || kind, x + 22, base, 9.5 * k, { bold: true, max: right * 0.34 - 28 });
        text([i.who ? kind : '', i.wants].filter(Boolean).join(' · '), x + right * 0.34, base, 9 * k, { max: right * 0.66 });
        rule(x, ry + rh * (n + 1), right);
      });
      ry += rh * mx.length + (notes ? 28 * k : 0);
    }
    if (notes) {
      text(say('Notes'), x, ry, 12, { bold: true });
      lines.forEach((l, i) => text(l, x, ry + (17 + i * 12) * k, 9 * k));
    }
  }
  return { w, h, title: [s.band, say('Stage plot')].filter(Boolean).join(' · '), ops };
}

type Write = (s: string, x: number, y: number, size: number, p?: { bold?: boolean; ink?: Ink; max?: number; align?: 'mid' | 'end' }) => void;
const spin = (cx: number, cy: number, rot: number, pts: [number, number][]): [number, number][] => {
  const a = (rot * Math.PI) / 4, c = Math.cos(a), n = Math.sin(a);
  return pts.map(([x, y]) => [cx + x * c - y * n, cy + x * n + y * c]);
};
const box = (w: number, h: number): [number, number][] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
/** A wedge seen from above: the long side is the grille, turned to the musician. */
export const WEDGE: [number, number][] = [[-15, -6], [15, -6], [11, 7], [-11, 7]];

function drawStage(ops: Op[], s: PlotSheet, say: Say, o: { metric: boolean; locale: string }, X: number, Y: number, w: number, h: number, text: Write) {
  const at = (i: PlotThing): [number, number] => [X + i.x * w, Y + i.y * h];
  // Risers first: whoever stands on one is drawn over it.
  for (const i of s.items.filter((t) => t.kind === 'riser')) {
    const [x, y] = at(i), side = (RISER / s.width) * w;
    ops.push({ k: 'poly', at: spin(x, y, i.rot, box(side, side)), fill: PALE, line: GREY, lw: 0.8, dash: [3, 2.5] });
    text(i.label || say('Riser'), x - side / 2 + 5, y - side / 2 + 10, 7, { ink: GREY, max: side - 10 });
  }
  for (const i of s.items) {
    if (i.kind === 'riser') continue;
    const [x, y] = at(i);
    const caption = (dy: number) => text(i.label, x, y + dy, 7.5, { align: 'mid', max: 92 });
    if (i.kind === 'player') {
      ops.push({ k: 'dot', x, y, r: 13, fill: i.lead ? LIME : BLACK, line: BLACK, lw: 1 });
      text(codeOf(i), x, y + 3.6, 10, { bold: true, ink: i.lead ? BLACK : WHITE, align: 'mid' });
      caption(22);
    } else if (i.kind === 'wedge') {
      ops.push({ k: 'poly', at: spin(x, y, i.rot, WEDGE), fill: WHITE, line: BLACK, lw: 1.2 });
      text(String(mixNumber(s, i.id)), x, y + 3, 8, { bold: true, align: 'mid' });
      caption(17);
    } else if (i.kind === 'iem') {
      ops.push({ k: 'rect', x: x - 14, y: y - 7, w: 28, h: 14, r: 7, fill: WHITE, line: BLACK, lw: 1.2 });
      text(`IE ${mixNumber(s, i.id)}`, x, y + 2.8, 8, { bold: true, align: 'mid' });
      caption(17);
    } else {
      const [bw, bh, tag] = i.kind === 'speaker' ? [13, 32, ''] : i.kind === 'di' ? [20, 13, 'DI'] : i.kind === 'power' ? [20, 13, 'AC'] : [32, 15, say('Amp')];
      ops.push({ k: 'poly', at: spin(x, y, i.rot, box(bw, bh)), fill: i.kind === 'speaker' ? BLACK : i.kind === 'amp' ? PALE : WHITE, line: BLACK, lw: 1 });
      if (tag) text(tag, x, y + 2.7, 7.5, { bold: true, align: 'mid', max: 28 });
      caption(bh / 2 + 10);
    }
  }
}
/** What the sheet is called, for the PDF's file name. */
export function fileName(s: PlotSheet) {
  const plain: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' };
  const slug = s.band.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[łøđßæœı]/g, (c) => plain[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return slug ? `stage-plot-${slug}` : 'stage-plot';
}
