import { describe, expect, it } from 'vitest';
import { asStageData, duplicatePlot, freeSpot, newId, playersOf, presetItem, starterStage, toStageRow, type PlotItem, type StagePlot } from '../stagePlot';
import { arrange, cramped, firstPlot, followEdit, roomier, sameSpots, withSingers, wedgesOf } from '../stageLayout';

const V = 'Vocals', G = 'Guitar', GV = 'Guitar / Vocals', B = 'Bass', D = 'Drums', K = 'Keys', S = 'Sax', T = 'Trumpet', O = 'Trombone', P = 'Percussion', DB = 'Double bass', VN = 'Violin', VC = 'Cello';
const BANDS: Record<string, string[]> = {
  solo: [G], duo: [V, G], trio: [GV, B, D], four: [V, G, B, D], five: [V, 'Guitar / Backing vocals', B, D, K], six: [V, G, G, B, D, K],
  seven: [V, V, G, G, B, D, K], soul: [V, V, G, B, D, K, S, T], wedding: [V, V, G, B, D, P, K, S, T, O], big: [V, V, V, G, G, B, D, P, K, S, T, O],
  jazz: [S, K, DB, D], jazzTrio: [K, DB, D], folk: [GV, VN, DB], strings: [VN, VN, VC], club: ['DJ', S, P], twoGuitarsDj: [GV, GV, 'dj', 'Percussions'],
  owner: ['Double bass / Vocals', GV, 'Percussions', 'saxophone'], cajon: [V, G, 'Cajon'], unknown: ['', '', '', ''], twoDrums: [V, D, D, B, G, G],
};
const plotOf = (band: string, widthM = 7.3, depthM = 4.9) => starterStage(BANDS[band].map((instrument, i) => ({ name: `P${i}`, instrument })), undefined, { widthM, depthM }).plots[0];
const at = (p: StagePlot, instrument: string) => playersOf(p).find((i) => i.instrument === instrument)!;
const free = (items: PlotItem[], want: { x: number; y: number }) => freeSpot(items, want, { ratio: 1.5, gap: 0.16 });
const edit = (prev: StagePlot, next: StagePlot, auto: boolean, dragged = false) => followEdit(prev, next, { auto, dragged, free, id: newId });

describe('where everybody stands', () => {
  it('keeps every band on the stage and nobody on top of another', () => {
    for (const [w, d] of [[6, 4], [7.3, 4.9]] as const) {
      for (const band of Object.keys(BANDS)) {
        const p = plotOf(band, w, d);
        const all = playersOf(p);
        for (const i of p.items) {
          expect(i.x, band).toBeGreaterThanOrEqual(0);
          expect(i.x, band).toBeLessThanOrEqual(1);
          expect(i.y > 0 && i.y < 1, band).toBe(true);
        }
        // Ten and more on 6 × 4 m are tight whatever you do: the editor says so (roomier).
        const least = all.length >= 10 && w === 6 ? 0.65 : 0.75;
        all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.hypot((a.x - b.x) * w, (a.y - b.y) * d), `${band} ${w} m`).toBeGreaterThan(least)));
        expect(sameSpots(arrange(p), p), band).toBe(true);
      }
    }
  });

  it('puts drums at the back, the singer in the middle, horns together', () => {
    const p = plotOf('soul');
    expect(at(p, 'drums').y).toBeLessThan(0.35);
    expect(at(p, 'drums').x).toBeCloseTo(0.5, 2);
    expect(playersOf(p).find((i) => i.lead)).toMatchObject({ x: 0.5, y: 0.67 });
    expect(Math.sign(at(p, 'sax').x - 0.5)).toBe(Math.sign(at(p, 'trumpet').x - 0.5));
  });

  it('jazz: piano on one side, double bass in the middle, drums on the other', () => {
    const p = plotOf('jazz');
    expect(at(p, 'keys').x).toBeLessThan(at(p, 'double-bass').x);
    expect(at(p, 'double-bass').x).toBeLessThan(at(p, 'drums').x);
    expect(at(p, 'double-bass')).toMatchObject({ code: 'DB', label: 'Double bass' });
  });

  it('a monitor for every musician, and no PA', () => {
    const p = plotOf('owner');
    expect(p.items.some((i) => i.kind === 'speaker')).toBe(false);
    for (const i of playersOf(p)) expect(p.items.filter((w) => w.of === i.id).length, i.label).toBe(1);
  });
});

describe('room', () => {
  it('says which stage is enough for a big band, and nothing for a small one', () => {
    expect(roomier(plotOf('four', 6, 4), 'metric')).toBeNull();
    const more = roomier(plotOf('wedding', 6, 4), 'metric');
    expect(more && more[0]).toBeGreaterThan(6);
  });
  it('marks who overlaps, and a size set by hand counts', () => {
    const p = plotOf('duo');
    expect(cramped(p.items, 7.3, 4.9).size).toBe(0);
    const wide = { ...p, items: p.items.map((i) => (i.instrument === 'guitar' ? { ...i, widthM: 5 } : i)) };
    expect(cramped(wide.items, 7.3, 4.9).has(at(p, 'vocals').id)).toBe(true);
  });
});

describe('changing the plot', () => {
  const prev = withSingers(plotOf('four'), []);
  it('the monitor goes with its musician, and the others stay', () => {
    const vox = at(prev, 'vocals');
    const own = [...wedgesOf(prev, vox)];
    expect(own).toHaveLength(1);
    const { plot, auto } = edit(prev, { ...prev, items: prev.items.map((i) => (i.id === vox.id ? { ...i, x: 0.3 } : i)) }, true);
    expect(auto).toBe(false);
    expect(plot.items.find((i) => i.id === own[0])!.x).toBeCloseTo(0.3, 2);
    expect(at(plot, 'guitar')).toMatchObject({ x: at(prev, 'guitar').x });
  });
  it('lines up with a neighbour when dragged, not with the arrow keys', () => {
    const vox = at(prev, 'vocals');
    const y = at(prev, 'drums').y;
    const next = { ...prev, items: prev.items.map((i) => (i.id === vox.id ? { ...i, x: 0.3, y: y + 0.02 } : i)) };
    expect(at(edit(prev, next, true, true).plot, 'vocals').y).toBe(y);
    expect(at(edit(prev, next, true).plot, 'vocals').y).toBeCloseTo(y + 0.02, 5);
  });
  it('a new musician: everyone again while nobody was moved, else only the new one', () => {
    const sax = presetItem('sax');
    const next = { ...prev, items: [...prev.items, sax] };
    const again = edit(prev, next, true).plot;
    expect(sameSpots(again, arrange(again))).toBe(true);
    expect(wedgesOf(again, at(again, 'sax')).size).toBe(1);
    const only = edit(prev, next, false).plot;
    for (const i of prev.items) expect(only.items.find((o) => o.id === i.id)).toEqual(i);
  });
  it('taking someone away takes their monitor; the PA goes to the front corners', () => {
    const vox = at(prev, 'vocals');
    const own = [...wedgesOf(prev, vox)][0];
    const gone = edit(prev, { ...prev, items: prev.items.filter((i) => i.id !== vox.id) }, false).plot;
    expect(gone.items.some((i) => i.id === own)).toBe(false);
    const pa = (id: string): PlotItem => ({ id, kind: 'speaker', x: 0.5, y: 0.5 });
    const one = edit(prev, { ...prev, items: [...prev.items, pa('a')] }, true).plot;
    const two = edit(one, { ...one, items: [...one.items, pa('b')] }, true).plot;
    expect(two.items.filter((i) => i.kind === 'speaker').map((i) => i.x > 0.5)).toEqual([true, false]);
  });
  it('another stage size places everyone again', () => {
    const { plot } = edit(prev, { ...prev, widthM: 12, depthM: 8 }, true);
    expect(sameSpots(plot, arrange(plot))).toBe(true);
    expect(sameSpots(plot, prev)).toBe(false);
  });
});

it('keeps whose monitor it is, who sings and a room set by hand once stored; a copy keeps them for its own items', () => {
  const p = firstPlot({ id: 'p', name: 'Full band', widthM: 6, depthM: 4, items: [{ ...presetItem('vocals'), widthM: 1.5 }] }, newId);
  const back = asStageData(toStageRow({ ...asStageData(null), plots: [p] })).plots[0];
  expect(back.items[0]).toMatchObject({ sings: true, widthM: 1.5 });
  expect(back.items[1]).toMatchObject({ kind: 'wedge', of: p.items[0].id });
  const copy = duplicatePlot(p, 'Trio');
  expect(copy.items[1].of).toBe(copy.items[0].id);
});
