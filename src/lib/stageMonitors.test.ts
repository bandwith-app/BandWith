// Gianluca, Dec 28: a monitor for every musician in a new drawing; saved plots are left as they are.
import { describe, expect, it } from 'vitest';
import { asStageData, freeSpot, mixesFromPlot, newId, presetItem, starterStage, type MonitorMix, type PlotItem, type StagePlot } from './stagePlot';
import { arrange, cramped, followEdit, roomier } from './stageLayout';

const BANDS = {
  trio: ['Keys', 'Double bass', 'Drums'],
  five: ['Vocals', 'Guitar', 'Bass', 'Keys', 'Drums'],
  ten: ['Vocals', 'Vocals', 'Guitar', 'Bass', 'Keys', 'Drums', 'Percussion', 'Sax', 'Trumpet', 'DJ'],
};
const SIZES = [[3.96, 3.05], [6.1, 3.05], [7.3, 4.9]];
const NAMES = ['Nora', 'Theo', 'Sam', 'Lena', 'Gus', 'Iris', 'Marcus', 'Priya', 'Dana', 'Joel'];
const lineup = (list: string[]) => list.map((instrument, i) => ({ name: NAMES[i], instrument }));
const players = (p: StagePlot) => p.items.filter((i) => i.kind === 'player');
const wedges = (p: StagePlot) => p.items.filter((i) => i.kind === 'wedge');
const oneEach = (p: StagePlot) => expect(players(p).map((m) => wedges(p).filter((w) => w.of === m.id).length)).toEqual(players(p).map(() => 1));
const free = (items: PlotItem[], want: { x: number; y: number }) => freeSpot(items, want, { ratio: 1.5, gap: 0.16 });

/** Wedges that are under a circle, a name or a number box, or off the stage, as drawn on a 360 px phone. */
const covered = (p: StagePlot) => {
  const W = 295, H = W / Math.min(2.1, Math.max(1.3, p.widthM! / p.depthM!));
  const box = (cx: number, cy: number, w: number, h: number) => ({ l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 });
  const hit = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
  return wedges(p).flatMap((w) => {
    const me = box(w.x * W, w.y * H, 22, 13);
    const out = me.l < -1 || me.r > W + 1 || me.t < -1 || me.b > H + 1 ? ['off the stage'] : [];
    for (const m of players(p)) {
      const [x, y] = [m.x * W, m.y * H];
      if (hit(me, box(x, y, 34, 34))) out.push(`${m.label} circle`);
    }
    return out;
  });
};

describe('a new drawing', () => {
  it.each(Object.entries(BANDS))('%s: one wedge each, clear of the circles, on every stage', (_, list) => {
    for (const [widthM, depthM] of SIZES) {
      const plot = starterStage(lineup(list), undefined, { widthM, depthM }).plots[0];
      oneEach(plot);
      expect(covered(plot), `${widthM} × ${depthM}`).toEqual([]);
      for (const w of wedges(plot)) expect(w.y).toBeGreaterThan(players(plot).find((m) => m.id === w.of)!.y);
    }
  });
  it('none for who is on in-ears in the band’s mixes, by first name; with two of that name, both get one', () => {
    const mixes: MonitorMix[] = [{ id: 'm', kind: 'iem', who: 'gus', wants: '', itemIds: [] }];
    const plot = starterStage(lineup(BANDS.five), undefined, { widthM: 7.3, depthM: 4.9 }, mixes).plots[0];
    expect(wedges(plot)).toHaveLength(4);
    expect(wedges(plot).map((w) => w.of)).not.toContain(players(plot).find((p) => p.instrument === 'drums')!.id);
    const twins = starterStage([{ name: 'Gus A', instrument: 'Drums' }, { name: 'Gus B', instrument: 'Bass' }], undefined, undefined, mixes).plots[0];
    expect(wedges(twins)).toHaveLength(2);
  });
  it('wedges alone never make a stage tight', () => {
    const plot = starterStage(lineup(BANDS.five), undefined, { widthM: 7.3, depthM: 4.9 }).plots[0];
    const dr = players(plot).find((p) => p.instrument === 'drums')!;
    const piled = plot.items.map((i) => (i.kind === 'wedge' ? { ...i, x: dr.x, y: dr.y } : i));
    expect([...cramped(piled, 7.3, 4.9)]).toEqual([]);
    expect(roomier(plot, 'metric')).toBeNull();
  });
  it('the mix list made from it names each wedge after its musician', () => {
    const s = starterStage(lineup(BANDS.five), undefined, { widthM: 6.1, depthM: 3.05 });
    expect(mixesFromPlot(s.plots[0], s.inputs).map((m) => m.who).sort()).toEqual(['Gus', 'Lena', 'Nora', 'Sam', 'Theo']);
  });
});

describe('in the editor', () => {
  const start = starterStage(lineup(BANDS.trio), undefined, { widthM: 7.3, depthM: 4.9 }).plots[0];
  const add = (plot: StagePlot, auto: boolean) => followEdit(plot, { ...plot, items: [...plot.items, { ...presetItem('sax'), id: 'sx' }] }, { auto, free, id: newId }).plot;
  const without = (plot: StagePlot, id: string, auto = false) => followEdit(plot, { ...plot, items: plot.items.filter((i) => i.id !== id) }, { auto, free, id: newId }).plot;

  it.each([true, false])('a musician added brings a wedge, and takes it away again (auto %s)', (auto) => {
    const more = add(start, auto);
    oneEach(more);
    expect(wedges(without(more, 'sx', auto))).toHaveLength(3);
  });
  it('a wedge placed by hand stays when the musician in front of it goes', () => {
    const p = players(start)[0];
    const bare = { ...start, items: [...players(start), { id: 'hand', kind: 'wedge' as const, x: p.x, y: p.y + 0.2 }] };
    expect(wedges(without(bare, p.id)).map((w) => w.id)).toEqual(['hand']);
    // Suggest positions moves it and does not make it the musician's.
    const suggested = arrange(bare);
    expect(wedges(suggested)).toHaveLength(1);
    expect(wedges(suggested)[0].of).toBeUndefined();
  });
});

describe('a plot already saved', () => {
  const old = { plots: [{ id: 'a', name: 'Full band', width_m: 7.3, depth_m: 4.9, items: [{ id: 'd', kind: 'player', code: 'DR', x: 0.5, y: 0.2 }, { id: 'k', kind: 'player', code: 'KY', x: 0.2, y: 0.24 }] }] };
  it('gets no wedge: not on opening, not on Suggest positions, not on a move or another size', () => {
    const plot = asStageData(old as never).plots[0];
    expect(wedges(plot)).toHaveLength(0);
    expect(wedges(arrange(plot))).toHaveLength(0);
    for (const next of [{ ...plot, widthM: 10 }, { ...plot, items: plot.items.map((i) => (i.id === 'd' ? { ...i, x: 0.7 } : i)) }])
      expect(wedges(followEdit(plot, next, { auto: true, free, id: newId }).plot)).toHaveLength(0);
  });
});
