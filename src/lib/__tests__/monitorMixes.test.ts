import { describe, it, expect } from 'vitest';
import { asStageData, toStageRow, mixBadge, mixesFromPlot, pruneMixes, mixText, type MonitorMix, type StageData } from '../stagePlot';
import { bandRiderFromGig, gigFromBandRider, riderChanges, toBandStageRow, asBandRider } from '../bandRider';

/**
 * Plan R7: monitor mixes. Mix # (its place in the list), wedge or IEM, who,
 * what they want, and which wedges / IEM packs on the plot carry it. Kept in
 * its own column (event_stage.monitor_mixes, 209): older apps never write it.
 */
const row = {
  plots: [
    {
      id: 'full',
      name: 'Full band',
      items: [
        { id: 'dr', kind: 'player', code: 'DR', x: 0.5, y: 0.2 },
        { id: 'vx', kind: 'player', code: 'VX', x: 0.5, y: 0.66, lead: true },
        { id: 'ky', kind: 'player', code: 'KY', x: 0.2, y: 0.66 },
        { id: 'w-ky', kind: 'wedge', x: 0.2, y: 0.9 },
        { id: 'w-vx', kind: 'wedge', x: 0.5, y: 0.92 },
      ],
    },
  ],
  plot_extras: { full: [{ id: 'iem-dr', kind: 'iem', x: 0.6, y: 0.25, label: 'Marta' }] },
  inputs: [
    { id: 'c0', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Marta', itemId: 'dr' },
    { id: 'c1', source: 'Keys L', mic: 'DI', kind: 'di', who: 'Lena', itemId: 'ky' },
    { id: 'c2', source: 'Lead vox', mic: 'Beta 58', kind: 'mic', who: 'Leo', itemId: 'vx' },
  ],
  band_brings: [],
  venue_provides: [],
  monitor_mixes: [
    { id: 'm1', kind: 'wedge', who: 'Leo', wants: 'More vox, kick', items: ['w-vx'] },
    { id: 'm2', kind: 'iem', who: 'Marta', wants: 'Click, bass', items: ['iem-dr'] },
  ],
};

describe('monitor mixes: read and write', () => {
  it('reads the mixes of a row, in order', () => {
    const st = asStageData(row as any);
    expect(st.monitorMixes).toEqual([
      { id: 'm1', kind: 'wedge', who: 'Leo', wants: 'More vox, kick', itemIds: ['w-vx'] },
      { id: 'm2', kind: 'iem', who: 'Marta', wants: 'Click, bass', itemIds: ['iem-dr'] },
    ]);
  });

  it('cleans what it reads: unknown kinds are wedges, long text is cut, empty mixes and extra ones go', () => {
    const st = asStageData({
      ...row,
      monitor_mixes: [
        { id: 'a', kind: 'sidefill', who: '  Leo ', wants: 'x'.repeat(200), items: ['w-vx', 7, 'w-vx'] },
        { kind: 'iem' },
        'nope',
        ...Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, kind: 'iem', who: `P${i}` })),
      ],
    } as any);
    const [first, second] = st.monitorMixes!;
    expect(first).toMatchObject({ id: 'a', kind: 'wedge', who: 'Leo', itemIds: ['w-vx'] });
    expect(first.wants).toHaveLength(80);
    expect(second.who).toBe('P0');
    expect(st.monitorMixes).toHaveLength(24);
  });

  it('a row without the column (database before 209) has no mixes to write back', () => {
    const { monitor_mixes: _m, ...old } = row;
    const st = asStageData(old as any);
    expect(st.monitorMixes).toBeUndefined();
    expect(toStageRow(st)).not.toHaveProperty('monitor_mixes');
  });

  it('writes them in their own column, never inside plots or inputs (older apps erase unknown keys there)', () => {
    const out = toStageRow(asStageData(row as any));
    expect(out.monitor_mixes).toEqual(row.monitor_mixes);
    expect(JSON.stringify(out.plots)).not.toContain('More vox');
    expect(JSON.stringify(out.inputs)).not.toContain('More vox');
    // Emptied on purpose: written as [] so it sticks.
    expect(toStageRow({ ...asStageData(row as any), monitorMixes: [] }).monitor_mixes).toEqual([]);
  });
});

describe('the mix number on the plot', () => {
  const mixes = asStageData(row as any).monitorMixes!;
  it('a wedge or IEM pack carries the number of its mix', () => {
    expect(mixBadge('w-vx', mixes)).toBe('M1');
    expect(mixBadge('iem-dr', mixes)).toBe('M2');
    expect(mixBadge('w-ky', mixes)).toBe('');
    expect(mixBadge('w-vx', undefined)).toBe('');
  });

  it('the number follows the list: moving a mix up renumbers its wedge', () => {
    expect(mixBadge('iem-dr', [mixes[1], mixes[0]])).toBe('M1');
  });

  it('a monitor removed from the plot leaves its mix, without the dangling link', () => {
    const st = asStageData(row as any);
    const plots = st.plots.map((p) => ({ ...p, items: p.items.filter((i) => i.id !== 'w-vx') }));
    expect(pruneMixes(st.monitorMixes, plots)).toEqual([
      { id: 'm1', kind: 'wedge', who: 'Leo', wants: 'More vox, kick', itemIds: [] },
      { id: 'm2', kind: 'iem', who: 'Marta', wants: 'Click, bass', itemIds: ['iem-dr'] },
    ]);
    expect(pruneMixes(undefined, plots)).toBeUndefined();
  });
});

describe('mixes built from the plot', () => {
  it('one mix per wedge and IEM pack, left to right, named after who stands there', () => {
    const st = asStageData(row as any);
    const built = mixesFromPlot(st.plots[0], st.inputs);
    expect(built.map((m) => [m.kind, m.who, m.itemIds])).toEqual([
      ['wedge', 'Lena', ['w-ky']],
      ['wedge', 'Leo', ['w-vx']],
      ['iem', 'Marta', ['iem-dr']],
    ]);
    expect(built.every((m) => m.wants === '' && !!m.id)).toBe(true);
  });
});

describe('one line per mix, for the PDF and the venue page', () => {
  it('"1 · Wedge · Leo: More vox, kick"', () => {
    const [m1, m2] = asStageData(row as any).monitorMixes!;
    expect(mixText(m1, 0)).toBe('1 · Wedge · Leo: More vox, kick');
    expect(mixText({ ...m2, wants: '' }, 1)).toBe('2 · IEM · Marta');
    expect(mixText({ ...m2, who: '', wants: 'Click' }, 2, (s) => (s === 'IEM' ? 'In-ear' : s))).toBe('3 · In-ear: Click');
  });
});

describe('band rider (R6) carries the mixes', () => {
  const gig = (): StageData => asStageData(row as any);
  it('copies them both ways and writes them on band_stage', () => {
    const band = bandRiderFromGig(gig(), '');
    expect(band.stage.monitorMixes).toHaveLength(2);
    expect(toBandStageRow(band).monitor_mixes).toEqual(row.monitor_mixes);
    expect(asBandRider(toBandStageRow(band) as any).stage.monitorMixes).toHaveLength(2);
    const copy = gigFromBandRider(band.stage);
    expect(copy.monitorMixes).toEqual(band.stage.monitorMixes);
    copy.monitorMixes![0].wants = 'Less keys';
    expect(band.stage.monitorMixes![0].wants).toBe('More vox, kick');
  });

  it('a different mix is a change for this gig', () => {
    const band = bandRiderFromGig(gig(), '').stage;
    const mine = gig();
    mine.monitorMixes = (mine.monitorMixes as MonitorMix[]).map((m, i) => (i === 0 ? { ...m, wants: 'Less keys' } : m));
    expect(riderChanges(band, mine)).toEqual(['monitors']);
    // Not loaded on one side (database before 209): not a change.
    expect(riderChanges(band, { ...gig(), monitorMixes: undefined })).toEqual(['monitors']);
    expect(riderChanges({ ...band, monitorMixes: undefined }, { ...gig(), monitorMixes: undefined })).toEqual([]);
  });
});
