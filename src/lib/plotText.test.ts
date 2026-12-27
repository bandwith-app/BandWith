import { describe, expect, it } from 'vitest';
import { placePlotText, type PlotMarkBox, type Rect } from './plotText';

const LETTER = { width: 7.44, height: 14 };
const hit = (a: Rect, b: Rect) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** A six-piece band as it is drawn: circles of `d`, a monitor in front of each singer, power at the back. */
const band = (W: number, d: number): { marks: PlotMarkBox[]; stage: { width: number; height: number } } => {
  const H = W / 1.6;
  const at = (id: string, kind: PlotMarkBox['kind'], x: number, y: number, w: number, h: number, more: Partial<PlotMarkBox> = {}): PlotMarkBox => ({ id, kind, box: { left: x * W - w / 2, top: y * H - h / 2, width: w, height: h }, ...more });
  return {
    stage: { width: W, height: H },
    marks: [
      at('riser', 'riser', 0.5, 0.22, W / 3, H / 2.2, { caption: 'RISER 8 × 8 ft · 1 ft' }),
      at('dr', 'player', 0.5, 0.22, d, d, { badge: '1–4', caption: 'Drums' }),
      at('bs', 'player', 0.2, 0.3, d, d, { badge: '5', caption: 'Bass' }),
      at('gt', 'player', 0.8, 0.3, d, d, { badge: '6', caption: 'Guitar' }),
      at('ky', 'player', 0.2, 0.62, d, d, { badge: '7, 8, 11', caption: 'Keys' }),
      at('vx', 'player', 0.5, 0.65, d, d, { badge: '9', caption: 'Lead vocals' }),
      at('w1', 'wedge', 0.2, 0.88, 22, 10, { badge: 'M1', side: 'left' }),
      at('w2', 'wedge', 0.5, 0.92, 22, 10, { badge: 'M2', side: 'right' }),
      at('p1', 'power', 0.1, 0.06, 18, 18, { caption: '2 × 20 A' }),
      at('p2', 'power', 0.9, 0.06, 18, 18, { caption: '2 × 20 A' }),
    ],
  };
};

describe('the words of a drawn stage', () => {
  it.each([[256, 34], [326, 34], [600, 44], [900, 44]])('nothing is over anything else on a stage %i px wide', (W, d) => {
    const { marks, stage } = band(W, d);
    const { badges, captions } = placePlotText(marks, stage, LETTER);
    const words = [...Object.values(captions).filter((r): r is Rect => !!r), ...Object.values(badges)];
    const off: string[] = [];
    words.forEach((a, i) => words.slice(i + 1).forEach((b) => hit(a, b) && off.push(JSON.stringify([a, b]))));
    for (const [id, r] of Object.entries(captions)) for (const m of marks) if (r && m.kind !== 'riser' && hit(r, m.box)) off.push(`${id} over ${m.id}`);
    for (const [id, r] of Object.entries(badges)) for (const m of marks) if (m.kind !== 'riser' && m.id !== id && hit(r, m.box)) off.push(`${id}'s number over ${m.id}`);
    expect(off).toEqual([]);
    expect(words.every((r) => r.left >= 0 && r.left + r.width <= stage.width)).toBe(true);
  });

  it('a big stage has every name on it; a kind that does not fit is read under it, all of it', () => {
    const big = band(900, 44);
    expect(Object.values(placePlotText(big.marks, big.stage, LETTER).captions).every(Boolean)).toBe(true);
    const tight = band(256, 34);
    tight.marks.find((m) => m.id === 'vx')!.caption = 'Lead vocals and the acoustic guitar';
    const { captions } = placePlotText(tight.marks, tight.stage, LETTER);
    expect(['dr', 'bs', 'gt', 'ky', 'vx'].map((id) => captions[id])).toEqual([null, null, null, null, null]);
  });
});
