/**
 * BandWith's own icons for the client's quote page, which has no React: the
 * same paths as src/app/components/icons/custom-icons.tsx (Dot Icons: 24×24,
 * weight 2, round caps and joins), drawn as inline SVG. Never a unicode or
 * emoji glyph: iOS draws those as emoji (owner rule, 12-15).
 * quoteOwnIcons.test.ts keeps the paths equal to the app's.
 */
export const ICON_PATHS = {
  arrowUpRight: 'M8 5.5H18.5V16M5.5 18.5L14.5 9.5',
  check: 'M4.5 12.5L9.5 17.5L19.5 6.5',
} as const;

const NS = 'http://www.w3.org/2000/svg';

/** An icon in the colour of the text around it, hidden from screen readers. */
export function icon(name: keyof typeof ICON_PATHS, size = 18): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', width: String(size), height: String(size), fill: 'none',
    stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', focusable: 'false',
  })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICON_PATHS[name]);
  svg.append(path);
  return svg;
}
