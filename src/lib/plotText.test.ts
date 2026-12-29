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
    const words = [...Object.values(captions), ...Object.values(badges)].filter((r): r is Rect => !!r);
    const off: string[] = [];
    words.forEach((a, i) => words.slice(i + 1).forEach((b) => hit(a, b) && off.push(JSON.stringify([a, b]))));
    for (const [id, r] of Object.entries(captions)) for (const m of marks) if (r && m.kind !== 'riser' && hit(r, m.box)) off.push(`${id} over ${m.id}`);
    for (const [id, r] of Object.entries(badges)) for (const m of marks) if (m.kind !== 'riser' && m.id !== id && r && hit(r, m.box)) off.push(`${id}'s number over ${m.id}`);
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

/** The most a band usually draws: seven players, monitors, packs, stands, power and 20 channels, on 7.3 × 4.9 m. */
type Sizes = Record<'player' | 'wedge' | 'di' | 'iem' | 'power' | 'stand' | 'speaker', [number, number]>;
const fullBand = (W: number, size: Sizes): { marks: PlotMarkBox[]; stage: { width: number; height: number } } => {
  const H = (W * 4.9) / 7.3;
  const at = (id: string, kind: keyof Sizes, x: number, y: number, badge?: string): PlotMarkBox => {
    const [w, h] = size[kind];
    return { id, kind, box: { left: x * W - w / 2, top: y * H - h / 2, width: w, height: h }, badge, side: kind === 'wedge' || kind === 'iem' ? (x < 0.5 ? 'left' : 'right') : undefined };
  };
  return {
    stage: { width: W, height: H },
    marks: [
      at('dr', 'player', 0.5, 0.22, '1–7, 20'),
      at('bs', 'player', 0.24, 0.3, '8, 9'),
      at('ky', 'player', 0.12, 0.56, '12, 13, 17'),
      at('gt', 'player', 0.76, 0.3, '10, 11'),
      at('sx', 'player', 0.88, 0.56, '14'),
      at('bv', 'player', 0.68, 0.68, '16'),
      at('vx', 'player', 0.42, 0.68, '15'),
      at('w1', 'wedge', 0.42, 0.92, 'M1'),
      at('w2', 'wedge', 0.68, 0.92, 'M2'),
      at('w3', 'wedge', 0.14, 0.82, 'M3'),
      at('di', 'di', 0.27, 0.6, '18, 19'),
      at('s1', 'speaker', 0.03, 0.9),
      at('s2', 'speaker', 0.97, 0.9),
      at('p1', 'power', 0.08, 0.08),
      at('p2', 'power', 0.92, 0.08),
      at('i1', 'iem', 0.66, 0.14, 'M4'),
      at('t1', 'stand', 0.55, 0.8),
    ],
  };
};
/** The marks as the app and as the client's rider page draw them on a phone, and their letters at 100% and 120%. */
const APP: Sizes = { player: [34, 34], wedge: [22, 10], di: [22, 16], iem: [28, 16], power: [18, 18], stand: [18, 18], speaker: [12, 33.6] };
const PAGE: Sizes = { player: [34, 34], wedge: [28, 13], di: [22, 17], iem: [30, 17], power: [18, 18], stand: [16, 16], speaker: [14, 40] };
const WIDTHS = [252, 262, 272, 282, 292, 302, 310, 326, 360, 430, 520, 712];

/** By more than a hair's breadth. */
const covers = (a: Rect, b: Rect) =>
  Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 1 && Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 1;

describe('the numbers of a full stage on a narrow phone', () => {
  it.each([
    ['the app', APP, { width: 7.44, height: 14 }, 1],
    ['the app, larger text', APP, { width: 8.9, height: 17 }, 2],
    ['the client’s page', PAGE, { width: 7, height: 16 }, 1],
  ] as const)('%s: none is over another, nor over somebody else’s mark', (_, sizes, letter, mostUnder) => {
    const off: string[] = [];
    for (const W of WIDTHS) {
      const { marks, stage } = fullBand(W, sizes);
      const { badges } = placePlotText(marks, stage, LETTER, letter);
      const shown = marks.filter((m) => badges[m.id]);
      shown.forEach((m, i) => {
        for (const x of marks) if (x.id !== m.id && covers(badges[m.id]!, x.box)) off.push(`${W}: ${m.id} over ${x.id}`);
        for (const x of shown.slice(i + 1)) if (covers(badges[m.id]!, badges[x.id]!)) off.push(`${W}: ${m.id} and ${x.id}`);
      });
      const under = marks.filter((m) => m.badge && !badges[m.id]).map((m) => m.id);
      // The drawing keeps nearly all of them, and every monitor's mix.
      if (under.length > (W < 400 ? mostUnder : 0) || marks.some((m) => m.badge?.startsWith('M') && !badges[m.id])) off.push(`${W}: under the drawing ${under.join(', ')}`);
    }
    expect(off).toEqual([]);
  });

  it('with no free place left a channel goes under the drawing, the DI box first; a monitor’s mix stays', () => {
    const mark = (id: string, kind: PlotMarkBox['kind'], left: number, top: number, badge: string, side?: 'left'): PlotMarkBox => ({ id, kind, box: { left, top, width: 22, height: 16 }, badge, side });
    const marks = [mark('w', 'wedge', 2, 2, 'M1', 'left'), mark('di', 'di', 26, 2, '18, 19'), mark('p', 'player', 50, 2, '3')];
    const { badges } = placePlotText(marks, { width: 74, height: 20 }, LETTER);
    expect(badges.w).not.toBeNull();
    expect(badges.di).toBeNull();
  });
});

describe('the names after Suggest positions on a phone (an older plot, long labels)', () => {
  const mark = (id: string, kind: PlotMarkBox['kind'], x: number, y: number, w: number, h: number, more: Partial<PlotMarkBox> = {}): PlotMarkBox => ({ id, kind, box: { left: x * 323 - w / 2, top: y * 216 - h / 2, width: w, height: h }, ...more });
  const player = (id: string, x: number, y: number, caption: string, badge?: string) => mark(id, 'player', x, y, 44, 44, { caption, badge });
  const marks = [
    player('dr', 0.5, 0.24, 'Drums · riser', '1–4'),
    player('bs', 0.82, 0.24, 'Bass amp'),
    player('gt', 0.18, 0.67, 'Guitar amp'),
    player('ky', 0.18, 0.24, 'Keys'),
    player('vx', 0.5, 0.67, 'Lead vox', '9'),
    player('bv', 0.82, 0.67, 'Gtr / bvx'),
    mark('w1', 'wedge', 0.18, 0.49, 26.5, 17.6, { side: 'left' }),
    mark('w2', 'wedge', 0.5, 0.93, 26.5, 17.6, { side: 'right' }),
    mark('w3', 'wedge', 0.82, 0.93, 26.5, 17.6, { side: 'right' }),
    mark('sl', 'speaker', 0.03, 0.8, 22.1, 22),
    mark('sr', 'speaker', 0.97, 0.8, 22.1, 22),
  ];

  it('every name is by its musician, over nothing', () => {
    const { captions } = placePlotText(marks, { width: 323, height: 216 }, { width: 7.4, height: 14 });
    const names = ['dr', 'bs', 'gt', 'ky', 'vx', 'bv'].map((id) => [id, captions[id]] as const);
    expect(names.filter(([, r]) => !r).map(([id]) => id)).toEqual([]);
    for (const [id, r] of names) expect(marks.filter((m) => covers(r!, m.box)).map((m) => `${id} over ${m.id}`)).toEqual([]);
  });

  it('a name with no room straight under or over its musician slides beside that line before all go', () => {
    const at = (id: string, kind: PlotMarkBox['kind'], left: number, top: number, w: number, h: number, caption?: string): PlotMarkBox => ({ id, kind, box: { left, top, width: w, height: h }, caption });
    // Something over him and at both his sides; under him only the right half is free.
    const marks = [at('p', 'player', 100, 40, 40, 40, 'Guitar amp'), at('up', 'wedge', 90, 20, 60, 18), at('l', 'speaker', 60, 45, 38, 30), at('r', 'speaker', 142, 45, 38, 30), at('dl', 'wedge', 60, 82, 38, 16)];
    const r = placePlotText(marks, { width: 260, height: 160 }, LETTER).captions.p;
    expect(r).not.toBeNull();
    expect(marks.filter((m) => covers(r!, m.box))).toEqual([]);
  });
});

// Seen in the pictures of 2.1: "2 × 20 A" of the outlet by the riser's corner lay on the riser and on the keys' room, with the back of the stage free beside it.
describe('the words and the floor somebody else has', () => {
  const at = (id: string, kind: PlotMarkBox['kind'], x: number, y: number, w: number, h: number, more: Partial<PlotMarkBox> = {}): PlotMarkBox => ({ id, kind, box: { left: x * 326 - w / 2, top: y * 217 - h / 2, width: w, height: h }, ...more });
  const room = (x: number, y: number, w: number, h: number): Rect => ({ left: x * 326 - w / 2, top: y * 217 - h / 2, width: w, height: h });
  const marks = [
    at('riser', 'riser', 0.5, 0.25, 108, 108, { caption: 'RISER 8 × 8 FT · 1 FT' }),
    at('ky', 'player', 0.18, 0.24, 44, 44, { badge: '6, 7, 10', caption: 'Keys', area: room(0.18, 0.24, 68, 45) }),
    at('dr', 'player', 0.5, 0.24, 44, 44, { badge: '1–3', caption: 'Drums', area: room(0.5, 0.24, 90, 88) }),
    at('p1', 'power', 0.34, 0.05, 18, 18, { caption: '2 × 20 A' }),
    at('p2', 'power', 0.88, 0.05, 18, 18, { caption: '2 × 20 A' }),
  ];
  const floors = marks.flatMap((m) => (m.area ?? (m.kind === 'riser' ? m.box : null) ? [{ id: m.id, box: m.area ?? m.box }] : []));

  it('an outlet’s words, and a number, stay off the riser and off a musician’s room while there is a place beside', () => {
    const { badges, captions } = placePlotText(marks, { width: 326, height: 217 }, LETTER);
    const on = (id: string, r: Rect | null) => floors.filter((f) => f.id !== id && r && covers(r, f.box)).map((f) => `${id} on ${f.id}`);
    expect([captions.p1, captions.p2].every(Boolean)).toBe(true);
    expect([...on('p1', captions.p1), ...on('p2', captions.p2), ...on('ky', badges.ky), ...on('ky', captions.ky)]).toEqual([]);
  });

  it('with every other place taken they are still on the drawing', () => {
    const wall = [at('a', 'speaker', 0.2, 0.05, 60, 18), at('b', 'speaker', 0.34, 0.14, 90, 12)];
    const { captions } = placePlotText([marks[0], marks[3], ...wall], { width: 326, height: 217 }, LETTER);
    expect(captions.p1).not.toBeNull();
  });
});
