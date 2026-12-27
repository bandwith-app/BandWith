import { describe, expect, it } from 'vitest';
import { placePlotText, type PlotMarkBox, type Rect } from '../../lib/plotText';
import { crowdedNumbers } from '../crowded';

const hit = (a: Rect, b: Rect) =>
  Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 1 && Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 1;

/** The seven-piece of /rider.html?t=demo&state=full, 20 channels, drawn `W` px wide. */
const full = (W: number) => {
  const H = (W * 4.9) / 7.3;
  const d = W > 480 ? 40 : 34;
  const marks: PlotMarkBox[] = [];
  const put = (id: string, kind: PlotMarkBox['kind'], x: number, y: number, w: number, h: number, badge?: string, side?: 'left' | 'right') =>
    marks.push({ id, kind, box: { left: x * W - w / 2, top: y * H - h / 2, width: w, height: h }, badge, side });
  put('dr', 'player', 0.5, 0.22, d, d, '1–7, 20');
  put('bs', 'player', 0.24, 0.3, d, d, '8, 9');
  put('ky', 'player', 0.12, 0.56, d, d, '12, 13, 17');
  put('gt', 'player', 0.76, 0.3, d, d, '10, 11');
  put('sx', 'player', 0.88, 0.56, d, d, '14');
  put('bv', 'player', 0.68, 0.68, d, d, '16');
  put('vx', 'player', 0.42, 0.68, d, d, '15');
  put('w1', 'wedge', 0.42, 0.92, 28, 13, 'M1', 'left');
  put('w2', 'wedge', 0.68, 0.92, 28, 13, 'M2', 'right');
  put('w3', 'wedge', 0.14, 0.82, 28, 13, 'M3', 'left');
  put('di', 'di', 0.27, 0.6, 22, 17, '18, 19');
  put('i1', 'iem', 0.66, 0.14, 30, 17, 'M4', 'right');
  put('p1', 'power', 0.08, 0.08, 18, 18);
  put('p2', 'power', 0.92, 0.08, 18, 18);
  put('t1', 'stand', 0.55, 0.8, 16, 16);
  put('s1', 'speaker', 0.03, 0.9, 14, 40);
  put('s2', 'speaker', 0.97, 0.9, 14, 40);
  return { marks, stage: { width: W, height: H } };
};

describe('the numbers of a full stage on a narrow phone', () => {
  it.each([252, 292, 310, 520, 712])('at %i px none is over another, nor over somebody else’s mark', (W) => {
    const { marks, stage } = full(W);
    const { badges } = placePlotText(marks, stage, { width: 7.2, height: 14 }, { width: 7, height: 16 });
    const under = crowdedNumbers(marks, badges);
    const shown = marks.filter((m) => badges[m.id] && !under.has(m.id));
    const off: string[] = [];
    shown.forEach((m, i) => {
      for (const x of marks) if (x.id !== m.id && hit(badges[m.id], x.box)) off.push(`${m.id} over ${x.id}`);
      for (const x of shown.slice(i + 1)) if (hit(badges[m.id], badges[x.id])) off.push(`${m.id} and ${x.id}`);
    });
    expect(off).toEqual([]);
    // The drawing keeps nearly all of them: only what has no room goes.
    expect(under.size).toBeLessThanOrEqual(W < 400 ? 1 : 0);
  });

  it('a monitor’s mix stays on the drawing', () => {
    const box = { left: 100, top: 100, width: 28, height: 13 };
    const marks: PlotMarkBox[] = [{ id: 'a', kind: 'wedge', box, badge: 'M1' }, { id: 'b', kind: 'di', box: { ...box, left: 130 }, badge: '3' }];
    expect([...crowdedNumbers(marks, { a: { ...box, left: 120 }, b: { ...box, left: 125 } })]).toEqual(['b']);
  });
});
