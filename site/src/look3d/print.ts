// @ts-nocheck
// Prints the face of a pad. The canvas is exactly the flat top of the pad, so every inset below is a real distance from its edge.
// Red = full ink, green = dim ink. The shader turns them into paint under the same light as the pad.
import { path } from './app-ui.js';
const IN = 62; let SMALL = 60, BIG = 120; export const forPhone = p => { SMALL = p ? 80 : 60; BIG = p ? 136 : 120; };
const font = (x, w, s, ls) => { x.font = `${w} ${s}px neue-haas-grotesk-display, 'Helvetica Neue', Arial, sans-serif`; x.wordSpacing = `${(.09 * s).toFixed(2)}px`; x.letterSpacing = `${(ls * s).toFixed(2)}px`; };
const put = (x, t, left, base) => x.fillText(t, left + x.measureText(t).actualBoundingBoxLeft, base); // the first stroke sits on the inset
const wide = (x, t) => { const m = x.measureText(t); return m.actualBoundingBoxRight + m.actualBoundingBoxLeft; };
let common = 0;
export const fitSet = (x, set) => { common = BIG; for (const d of set) if (d.length === 2 && d[0] && d[0] !== 'MAY') { font(x, 700, common, -.034); while (wide(x, d[1]) > 512 - IN * 2 && common > 84) font(x, 700, --common, -.034); } };
export function faces(x, d, w, h, lime) {
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = x.strokeStyle = '#f00';
  if (lime) {
    if (d[1][0] === '@') { const k = 12.5; x.save(); x.translate(w / 2 - 12 * k, h / 2 - 12 * k); x.scale(k, k); x.lineWidth = 2; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(path[d[1].slice(1)])); x.restore(); return; }
    font(x, 700, 92, -.028); const capA = x.measureText('M').actualBoundingBoxAscent, wa = wide(x, d[0]); font(x, 700, 300, -.055); const capB = x.measureText(d[1]).actualBoundingBoxAscent, wb = wide(x, d[1]), gap = 38, top = (h - capA - gap - capB) / 2;
    put(x, d[1], (w - wb) / 2, top + capA + gap + capB); font(x, 700, 92, -.028); put(x, d[0], (w - wa) / 2, top + capA); return;
  }
  x.fillStyle = '#0f0'; font(x, 500, SMALL, -.004); while (wide(x, d[0]) > w - IN * 2) font(x, 500, parseFloat(x.font.split(' ')[1]) - 1, -.004); put(x, d[0], IN, IN + x.measureText('H').actualBoundingBoxAscent);
  x.fillStyle = '#f00';
  if (h > w) { const dimL = d.slice(1).map(t => t[0] === '~'), L = d.slice(1).map(t => t.replace('~', '')), many = L.length > 3; let s = many ? BIG * .66 : BIG; font(x, 700, s, -.034); const longest = () => Math.max(...L.map(t => wide(x, t))); while (longest() > w - IN * 2) font(x, 700, --s, -.034); const lead = many ? 1.22 : 1; L.forEach((t, i) => { x.fillStyle = dimL[i] ? '#0f0' : '#f00'; put(x, t, IN, h - IN - (L.length - 1 - i) * s * lead); }); }
  else { let s = d.size || common || BIG; font(x, 700, s, -.034); while (wide(x, d[1]) > w - IN * 2) font(x, 700, --s, -.034); put(x, d[1], IN, h - IN); }
  x.letterSpacing = '0px';
}
