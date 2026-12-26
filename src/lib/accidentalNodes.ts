/** ♭ and ♯ drawn as the app's (ui/Accidentals.tsx), for the pages without React. With styles/accidentals.css. */
import { ACC_H, ACC_SPLIT, ACCIDENTALS, type AccidentalChar } from './accidentalShapes';

const SVG = 'http://www.w3.org/2000/svg';
const attrs = <E extends Element>(el: E, to: Record<string, string>): E => {
  for (const [k, v] of Object.entries(to)) el.setAttribute(k, v);
  return el;
};

export function accidentalNodes(text: string): Node[] {
  return text.split(ACC_SPLIT).filter(Boolean).map((part) => {
    const a = ACCIDENTALS[part as AccidentalChar];
    if (!a) return document.createTextNode(part);
    const box = attrs(document.createElement('span'), { class: 'bw-acc' });
    const char = attrs(document.createElement('span'), { class: 'bw-acc-char' });
    char.textContent = part;
    const svg = attrs(document.createElementNS(SVG, 'svg'), { viewBox: `0 0 ${a.w} ${ACC_H}`, 'aria-hidden': 'true', focusable: 'false', 'data-acc-glyph': a.name });
    svg.append(attrs(document.createElementNS(SVG, 'path'), { d: a.d, fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    box.append(char, svg);
    return box;
  });
}
