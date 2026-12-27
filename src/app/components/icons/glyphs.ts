/**
 * BandWith icons as path data, for the places without React: the client pages
 * (quote.html, rider.html, deputy.html) and the Academy's static pages. The
 * React icons of the same name (./custom-icons) are drawn from these specs, so
 * both always look the same. Never a unicode glyph instead (↗ ✓ ▶ ☎ …): on iOS
 * those turn into emoji (scripts/no-glyph-icons.test.ts).
 */
import { arc, arcDots, dot, head, open, seg } from './geometry';

export interface GlyphSpec {
  /** Pills and dots (stroke). */
  d?: string;
  /** Heavier pills (`boldScale` × weight). */
  bold?: string;
  boldScale?: number;
  /** Always filled. */
  fill?: string;
}

const BELL = `M6 15V10.5A6 6 0 0 1 18 10.5V15M3.5 18.5H20.5${dot(12, 21.75)}`;
const CAL = 'M3.5 8V18.5M20.5 8V18.5M7 21.5H17M11 4.5H13M7.5 2.5V6.5M16.5 2.5V6.5';
const ROTATE = arcDots(12, 12, 8.5, 60, 240, 6) + arc(12, 12, 8.5, 270, 335) + head(12, 12, 8.5, 335, 1);

export const GLYPHS = {
  x: { d: `M6 6L9.5 9.5M14.5 14.5L18 18M18 6L14.5 9.5M9.5 14.5L6 18${dot(12, 12)}` },
  check: { d: 'M4.5 12.5L9.5 17.5L19.5 6.5' },
  arrowRight: { d: 'M4 12H15M13.5 5.5L20 12L13.5 18.5' },
  arrowUpRight: { d: 'M8 5.5H18.5V16M5.5 18.5L14.5 9.5' },
  arrowDown: { d: 'M12 4V15M18.5 13.5L12 20L5.5 13.5' },
  arrowUp: { d: 'M12 20V9M5.5 10.5L12 4L18.5 10.5' },
  rotateCw: { d: ROTATE },
  chevronDown: { d: 'M6 9L12 15L18 9' },
  arrowLeftRight: { d: 'M4 8H19M16 5L19 8L16 11M20 16H5M8 13L5 16L8 19' },
  play: { fill: 'M8 5.5v13l10.5-6.5z', d: 'M8 5.5v13l10.5-6.5z' },
  pencil: { d: dot(6.5, 17.5, 19.5, 4.5), bold: 'M10 14L16 8' },
  phone: {
    d: 'M8.5 3.5H6A2.5 2.5 0 0 0 3.5 6C3.5 13.5 10.5 20.5 18 20.5A2.5 2.5 0 0 0 20.5 18V15.5',
    bold: 'M8.5 3.5L10 7.5M20.5 15.5L16.5 14',
    boldScale: 1.5,
  },
  download: { d: 'M12 3.5V9.5M7.5 10L12 14.5L16.5 10M3.5 15V17.5M20.5 15V17.5M6.5 20.5H17.5' },
  send: { d: open([[21, 3], [3, 10.5], [10.5, 13.5], [13.5, 21]], true, 2.5) + seg(10.5, 13.5, 21, 3, 3.5) },
  calendar: { d: CAL + dot(8, 11.5, 12, 11.5, 16, 11.5, 8, 16, 12, 16, 16, 16) },
  bell: { d: BELL },
  bellOff: { d: `${BELL}M3 3L21 21` },
} satisfies Record<string, GlyphSpec>;

export type GlyphName = keyof typeof GLYPHS;

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * The icon as SVG markup. With `label` it is an image with that name; without,
 * it is decoration (aria-hidden), for icons next to their own text.
 */
export function iconSvg(name: GlyphName, opts: { size?: number; className?: string; label?: string; strokeWidth?: number } = {}): string {
  const { size = 18, className = 'ico', label, strokeWidth = 2 } = opts;
  const g: GlyphSpec = GLYPHS[name];
  const a11y = label ? `role="img" aria-label="${escAttr(label)}"` : 'aria-hidden="true"';
  const paths =
    (g.fill ? `<path d="${g.fill}" fill="currentColor" stroke="none"/>` : '') +
    (g.d ? `<path d="${g.d}"/>` : '') +
    (g.bold ? `<path d="${g.bold}" stroke-width="${strokeWidth * (g.boldScale ?? 2)}"/>` : '');
  return (
    `<svg class="${escAttr(className)}" ${a11y} focusable="false" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
  );
}

/** The icon as a DOM node (plain-TS pages). */
export function iconNode(name: GlyphName, opts: Parameters<typeof iconSvg>[1] = {}): SVGSVGElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = iconSvg(name, opts);
  return tpl.content.firstChild as SVGSVGElement;
}
