/**
 * Plan R4 (and R3's day-of-show details): what a venue acts on, kept in their
 * own columns (migration 206) so the apps already installed, which rebuild
 * `plots` with the kinds they know, can neither turn a riser into a musician
 * nor erase it.
 */
import { describe, it, expect } from 'vitest';
import { asStageData, channelNumbers, toStageRow, type StageData } from '../stagePlot';

const plotRow = {
  id: 'p1',
  name: 'Full band',
  width_m: 7.3,
  depth_m: 4.9,
  items: [{ id: 'dr', kind: 'player', code: 'DR', x: 0.5, y: 0.3, instrument: 'drums' }],
};

describe('plot extras (206)', () => {
  it('reads risers, power drops, stands and IEM packs from their own column into the plot', () => {
    const d = asStageData({
      plots: [plotRow],
      inputs: [],
      band_brings: [],
      venue_provides: [],
      plot_extras: {
        p1: [
          { id: 'r1', kind: 'riser', x: 0.5, y: 0.3, width_m: 2.4, depth_m: 2.4, height_m: 0.4 },
          { id: 'pw', kind: 'power', x: 0.1, y: 0.1, count: 2, amps: 20, label: 'Back wall' },
          { id: 'st', kind: 'stand', x: 0.6, y: 0.7 },
          { id: 'ie', kind: 'iem', x: 0.4, y: 0.7, label: 'Leo' },
          { id: 'bad', kind: 'player', x: 0.5, y: 0.5 },
          { kind: 'spaceship' },
        ],
        gone: [{ id: 'x', kind: 'riser', x: 0.5, y: 0.5 }],
      },
    });
    const items = d.plots[0].items;
    expect(items.map((i) => i.kind)).toEqual(['player', 'riser', 'power', 'stand', 'iem']);
    expect(items[1]).toMatchObject({ widthM: 2.4, depthM: 2.4, heightM: 0.4 });
    expect(items[2]).toMatchObject({ count: 2, amps: 20, label: 'Back wall' });
    expect(items[4]).toMatchObject({ label: 'Leo' });
    expect(d.extrasLoaded).toBe(true);
  });

  it('writes the new kinds only to plot_extras, never into plots (older apps would make them musicians)', () => {
    const d = asStageData({ plots: [plotRow], inputs: [], band_brings: [], venue_provides: [], plot_extras: {} });
    d.plots[0].items.push({ id: 'r1', kind: 'riser', x: 0.5, y: 0.3, widthM: 2.4, depthM: 1.8, heightM: 0.6 });
    const row = toStageRow(d);
    expect((row.plots as any[])[0].items.map((i: any) => i.kind)).toEqual(['player']);
    expect(row.plot_extras).toEqual({ p1: [{ id: 'r1', kind: 'riser', x: 0.5, y: 0.3, width_m: 2.4, depth_m: 1.8, height_m: 0.6 }] });
  });

  it('a stage read without the column never writes it (nothing to wipe), one read with it does', () => {
    const old = asStageData({ plots: [plotRow], inputs: [], band_brings: [], venue_provides: [] });
    expect(old.extrasLoaded).toBeUndefined();
    expect('plot_extras' in toStageRow(old)).toBe(false);
    const fresh = asStageData({ plots: [plotRow], inputs: [], band_brings: [], venue_provides: [], plot_extras: { p1: [{ id: 'r', kind: 'riser', x: 0.5, y: 0.5 }] } });
    fresh.plots[0].items = fresh.plots[0].items.filter((i) => i.kind !== 'riser');
    expect(toStageRow(fresh).plot_extras).toEqual({});
  });

  it('keeps power drops and risers within sane values', () => {
    const d = asStageData({
      plots: [plotRow],
      inputs: [],
      band_brings: [],
      venue_provides: [],
      plot_extras: { p1: [{ id: 'pw', kind: 'power', x: 3, y: -1, count: 99, amps: 9999 }, { id: 'r', kind: 'riser', x: 0.5, y: 0.5, height_m: 40 }] },
    });
    const [, pw, r] = d.plots[0].items;
    expect(pw).toMatchObject({ x: 1, y: 0, count: 12, amps: undefined });
    expect(r.heightM).toBeUndefined();
  });
});

describe('day-of-show details (206, show_info)', () => {
  it('reads and writes the contact, doors and curfew, sanitised', () => {
    const d = asStageData({
      plots: [],
      inputs: [],
      band_brings: [],
      venue_provides: [],
      show_info: { contact_name: '  Leo Marino ', contact_phone: '+1 (914) 555-0142', contact_role: 'Band leader', doors: '19:30', curfew: '25:99' },
    });
    expect(d.showInfo).toEqual({ contactName: 'Leo Marino', contactPhone: '+1 (914) 555-0142', contactRole: 'Band leader', doors: '19:30' });
    expect(toStageRow(d).show_info).toEqual({ contact_name: 'Leo Marino', contact_phone: '+1 (914) 555-0142', contact_role: 'Band leader', doors: '19:30' });
  });

  it('is written only when the stage carries it', () => {
    const d: StageData = asStageData({ plots: [], inputs: [], band_brings: [], venue_provides: [] });
    expect(d.showInfo).toBeUndefined();
    expect('show_info' in toStageRow(d)).toBe(false);
  });
});

describe('channel numbers on the plot', () => {
  const inputs = [
    { id: 'a', source: 'Kick', mic: 'Beta 52', kind: 'mic' as const, who: '', itemId: 'dr' },
    { id: 'b', source: 'Snare', mic: 'SM57', kind: 'mic' as const, who: '', itemId: 'dr' },
    { id: 'c', source: 'OH L', mic: 'C414', kind: 'mic' as const, who: '', itemId: 'dr' },
    { id: 'd', source: 'Bass', mic: 'DI', kind: 'di' as const, who: '', itemId: 'bs' },
    { id: 'e', source: 'Vox', mic: 'SM58', kind: 'mic' as const, who: '', itemId: 'vx' },
    { id: 'f', source: 'Click', mic: 'DI', kind: 'di' as const, who: '' },
    { id: 'g', source: 'Vox 2', mic: 'SM58', kind: 'mic' as const, who: '', itemId: 'vx' },
  ];
  it('lists the desk channels of each item, runs joined with a dash', () => {
    expect(channelNumbers('dr', inputs)).toBe('1–3');
    expect(channelNumbers('bs', inputs)).toBe('4');
    expect(channelNumbers('vx', inputs)).toBe('5, 7');
    expect(channelNumbers('nobody', inputs)).toBe('');
  });
});
