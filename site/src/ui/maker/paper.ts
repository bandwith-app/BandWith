/**
 * A sheet of paper as a list of shapes and words in points, for the free tools
 * (ui/plotMaker/, ui/setlistMaker/, ui/paper/). pdf.ts writes it in a PDF and paint.ts on a
 * canvas, so the two always look the same. Here: the inks, the paper sizes and
 * how wide a word is.
 */
import type { DotSpec } from '../../../../src/app/components/icons/geometry';

export type Ink = [r: number, g: number, b: number];
export type Op =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r?: number; fill?: Ink; line?: Ink; lw?: number; dash?: number[] }
  | { k: 'dot'; x: number; y: number; r: number; fill?: Ink; line?: Ink; lw?: number }
  | { k: 'poly'; at: [number, number][]; fill?: Ink; line?: Ink; lw?: number; dash?: number[] }
  | { k: 'text'; x: number; y: number; s: string; size: number; bold?: boolean; ink?: Ink }
  /** An instrument's drawing (24 × 24 path data), `size` wide, centred on x, y; black or white. */
  | { k: 'glyph'; x: number; y: number; size: number; spec: DotSpec; ink: Ink };
export type Page = { w: number; h: number; title: string; ops: Op[] };

export const LETTER = { w: 612, h: 792 }, A4 = { w: 595, h: 842 };
export const BLACK: Ink = [0, 0, 0], WHITE: Ink = [255, 255, 255], GREY: Ink = [90, 88, 86], HAIR: Ink = [200, 198, 195], PALE: Ink = [242, 240, 237], LIME: Ink = [213, 251, 70];

/* Helvetica's own widths (thousandths of the size), space to ~: the PDF measures with them; Arial has the same. */
const W = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const B = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const OTHER: Record<string, number> = { '·': 278, '’': 278, '‘': 278, '“': 500, '”': 500, '—': 1000, '…': 1000, '•': 350, '°': 400, '\u20ac': 556 };
const charOf = (c: string, bold: boolean) => {
  const base = c.normalize('NFD').charCodeAt(0);
  return OTHER[c] ?? (base >= 32 && base < 127 ? (bold ? B : W)[base - 32] : (c.codePointAt(0) ?? 0) > 0x2e7f ? 1000 : 600);
};
// The biggest letters that fit are found by trying: every character is looked up once.
const known = [new Map<string, number>(), new Map<string, number>()];
export function widthOf(s: string, size: number, bold = false): number {
  const seen = known[bold ? 1 : 0];
  let n = 0;
  for (const c of s) {
    let v = seen.get(c);
    if (v === undefined) seen.set(c, (v = charOf(c, bold)));
    n += v;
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
export function wrap(s: string, size: number, max: number, bold = false): string[] {
  return s.split('\n').flatMap((par) => {
    const out: string[] = [];
    let row = '';
    for (const word of par.split(/ +/)) {
      let w = word;
      if (row && widthOf(`${row} ${w}`, size, bold) > max) { out.push(row); row = ''; }
      while (widthOf(w, size, bold) > max) { let n = [...w].length; while (n > 1 && widthOf([...w].slice(0, n).join(''), size, bold) > max) n--; out.push([...w].slice(0, n).join('')); w = [...w].slice(n).join(''); }
      row = row ? `${row} ${w}` : w;
    }
    return [...out, row];
  });
}

/** A band's name for a file: "Città & Co." → "citta-co"; '' when nothing of it can be written. */
export function slugOf(name: string) {
  const plain: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i' };
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[łøđßæœı]/g, (c) => plain[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
