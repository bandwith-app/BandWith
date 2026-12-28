/** A sheet drawn in the page, from the same shapes as the PDF: what you see is what gets printed. */
import { esc } from './about';
import { widthOf, type Ink, type Page } from './paper';

const css = (c?: Ink) => (c ? `rgb(${c.join(',')})` : 'none');
const n = (v: number) => +v.toFixed(2);
export const svgOf = (p: Page, label: string) =>
  `<svg viewBox="0 0 ${p.w} ${p.h}" role="img" aria-label="${esc(label)}">${p.ops.map((o) => {
    // As wide as it is on paper, whatever letters this device has.
    if (o.k === 'text') return `<text x="${n(o.x)}" y="${n(o.y)}" font-size="${n(o.size)}"${o.bold ? ' font-weight="700"' : ''} fill="${css(o.ink ?? [0, 0, 0])}" textLength="${n(widthOf(o.s, o.size, o.bold))}" lengthAdjust="spacingAndGlyphs">${esc(o.s)}</text>`;
    if (o.k === 'glyph') return '';
    const look = `fill="${css(o.fill)}" stroke="${css(o.line)}" stroke-width="${o.lw ?? 1}"`;
    if (o.k === 'rect') return `<rect x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" rx="${o.r ?? 0}" ${look}/>`;
    if (o.k === 'dot') return `<circle cx="${n(o.x)}" cy="${n(o.y)}" r="${n(o.r)}" ${look}/>`;
    return `<path d="M${o.at.map((a) => a.map(n).join(' ')).join('L')}${o.at.length > 2 ? 'Z' : ''}" ${look}/>`;
  }).join('')}</svg>`;
