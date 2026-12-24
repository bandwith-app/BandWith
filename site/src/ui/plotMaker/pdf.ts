/**
 * A one-page PDF, written by hand: lines, shapes and real words in Helvetica,
 * which every reader has, so the file is a few KB and prints sharp. Helvetica in
 * a PDF covers the Western European alphabets; a name in another one (Łódź,
 * Кино, 夜) can't be written with it, so that sheet goes in as a picture instead
 * (picturePdf, painted by paint.ts) and nothing turns into question marks.
 */
import type { Ink, Op, Page } from './sheet';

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
function file(p: Page, content: string, resources: string, extra: string[] = []): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w} ${p.h}] /Resources << ${resources} >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Title ${utf16(p.title)} >>`,
    ...extra,
  ];
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = objects.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}

export const wordsPdf = (p: Page) => {
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  return file(p, p.ops.map((o) => draw(o, p.h)).join('\n'), '/Font << /F1 6 0 R /F2 7 0 R >>', [font('Helvetica'), font('Helvetica-Bold')]);
};
/** The page as one JPEG that fills it. */
export const picturePdf = (p: Page, jpeg: Uint8Array, w: number, h: number) => {
  let bytes = '';
  for (let i = 0; i < jpeg.length; i += 8192) bytes += String.fromCharCode(...jpeg.subarray(i, i + 8192));
  return file(p, `q ${p.w} 0 0 ${p.h} 0 0 cm /Im Do Q`, '/XObject << /Im 6 0 R >>', [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n${bytes}\nendstream`]);
};
