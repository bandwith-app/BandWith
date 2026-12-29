/**
 * A PDF of one page or more, written by hand: lines, shapes and real words in Helvetica,
 * which every reader has, so the file is a few KB and prints sharp. Helvetica in
 * a PDF covers the Western European alphabets; a name in another one (Łódź,
 * Кино, 夜) can't be written with it, so that page goes in as a picture instead
 * (painted by paint.ts) and nothing turns into question marks.
 */
import { glyphOps } from '../../../../src/lib/pdfGlyph';
import type { Ink, Op, Page } from './paper';

/** Windows-1252, 0x80–0x9F: the rest of it is Latin-1. */
const HIGH: Record<string, number> = { '\u20ac': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
const byteOf = (c: string): number | null => {
  const n = c.codePointAt(0)!;
  return (n >= 0x20 && n < 0x7f) || (n >= 0xa0 && n <= 0xff) ? n : HIGH[c] ?? null;
};
/** Every word of the page can be written in Helvetica. */
export const writable = (p: Page) => p.ops.every((o) => o.k !== 'text' || [...o.s.normalize('NFC')].every((c) => byteOf(c) != null));

const n = (v: number) => String(Math.round(v * 100) / 100);
const ink = (c: Ink) => c.map((v) => n(v / 255)).join(' ');
const str = (s: string) => `(${[...s.normalize('NFC')].map((c) => byteOf(c) ?? 0x3f).map((b) => (b === 0x28 || b === 0x29 || b === 0x5c ? `\\${String.fromCharCode(b)}` : String.fromCharCode(b))).join('')})`;
const K = 0.5523;

function draw(o: Op, h: number): string {
  if (o.k === 'text') return `BT /F${o.bold ? 2 : 1} ${n(o.size)} Tf ${ink(o.ink ?? [0, 0, 0])} rg 1 0 0 1 ${n(o.x)} ${n(h - o.y)} Tm ${str(o.s)} Tj ET`;
  if (o.k === 'glyph') return glyphOps(o.spec, o.x, h - o.y, o.size, o.ink[0] / 255);
  let path: string;
  const at = (x: number, y: number) => `${n(x)} ${n(h - y)}`;
  if (o.k === 'poly') path = `${o.at.map(([x, y], i) => `${at(x, y)} ${i ? 'l' : 'm'}`).join(' ')}${o.at.length > 2 ? ' h' : ''}`;
  else {
    const [x, y, w, hh, r] = o.k === 'dot' ? [o.x - o.r, o.y - o.r, o.r * 2, o.r * 2, o.r] : [o.x, o.y, o.w, o.h, o.r ?? 0], c = r * (1 - K), X = x + w, Y = y + hh;
    path = `${at(x + r, y)} m ${at(X - r, y)} l ${at(X - c, y)} ${at(X, y + c)} ${at(X, y + r)} c ${at(X, Y - r)} l ${at(X, Y - c)} ${at(X - c, Y)} ${at(X - r, Y)} c ${at(x + r, Y)} l ${at(x + c, Y)} ${at(x, Y - c)} ${at(x, Y - r)} c ${at(x, y + r)} l ${at(x, y + c)} ${at(x + c, y)} ${at(x + r, y)} c h`;
  }
  const dash = 'dash' in o && o.dash ? `[${o.dash.map(n).join(' ')}] 0 d ` : '';
  return `q ${o.fill ? `${ink(o.fill)} rg ` : ''}${o.line ? `${ink(o.line)} RG ${n(o.lw ?? 1)} w 1 j ` : ''}${dash}${path} ${o.fill && o.line ? 'B' : o.fill ? 'f' : 'S'} Q`;
}

/** The title in UTF-16, so it reads in any alphabet. */
const utf16 = (s: string) => `<FEFF${[...Array(s.length).keys()].map((i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase()}>`;
/** A page as its words and shapes, or as one JPEG that fills it. */
export type Part = Page | { page: Page; jpeg: Uint8Array; w: number; h: number };
const asPicture = (p: Part): p is Extract<Part, { jpeg: Uint8Array }> => 'jpeg' in p;

/** The pages in order: catalog, page list, two objects a page, the title (the first page's), then the fonts and the pictures. */
export function bookPdf(parts: Part[]): Uint8Array {
  const at = (i: number) => 3 + i * 2, info = at(parts.length), words = parts.some((p) => !asPicture(p));
  let next = info + 1;
  const extra: string[] = [], add = (o: string) => { extra.push(o); return next++; };
  const font = (name: string) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
  const fonts = words ? `/Font << /F1 ${font('Helvetica')} 0 R /F2 ${font('Helvetica-Bold')} 0 R >>` : '';
  const pages = parts.flatMap((part, i) => {
    let content: string, resources = fonts;
    const p = asPicture(part) ? part.page : part;
    if (asPicture(part)) {
      const { jpeg, w, h } = part;
      let bytes = '';
      for (let k = 0; k < jpeg.length; k += 8192) bytes += String.fromCharCode(...jpeg.subarray(k, k + 8192));
      content = `q ${p.w} 0 0 ${p.h} 0 0 cm /Im Do Q`;
      resources = `/XObject << /Im ${add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${bytes}\nendstream`)} 0 R >>`;
    } else content = p.ops.map((o) => draw(o, p.h)).join('\n');
    return [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << ${resources} >> /Contents ${at(i) + 1} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ];
  });
  const first = parts[0], objects = [
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>',
    `<< /Type /Pages /Kids [${parts.map((_, i) => `${at(i)} 0 R`).join(' ')}] /Count ${parts.length} >>`,
    ...pages,
    `<< /Title ${utf16((asPicture(first) ? first.page : first).title)} >>`,
    ...extra,
  ];
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}

export const wordsPdf = (p: Page) => bookPdf([p]);
/** The page as one JPEG that fills it. */
export const picturePdf = (page: Page, jpeg: Uint8Array, w: number, h: number) => bookPdf([{ page, jpeg, w, h }]);
