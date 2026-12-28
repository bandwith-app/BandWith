// What walking the stage plot as its people asked for.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { arrange, followEdit, roomier } from '@/lib/stageLayout';
import { freeSpot, newId, presetItem, starterStage, type PlotItem, type StagePlot } from '@/lib/stagePlot';
import { StagePlotView } from '../StagePlotView';

afterEach(cleanup);

const five = (widthM: number, depthM: number) =>
  starterStage(['Vocals', 'Guitar', 'Bass', 'Keys', 'Drums'].map((instrument, i) => ({ name: `P${i}`, instrument })), undefined, { widthM, depthM }).plots[0];
const jazz: StagePlot = { id: 'j', name: 'Full band', widthM: 6, depthM: 4, items: [{ ...presetItem('drums'), x: 0.5, y: 0.24 }, presetItem('keys'), presetItem('double-bass'), { id: 'r', kind: 'riser', x: 0.5, y: 0.22, widthM: 2, depthM: 2 }] };
const riserOff = (p: StagePlot) => {
  const d = p.items.find((i) => i.instrument === 'drums')!, r = p.items.find((i) => i.kind === 'riser')!;
  return [+(r.x - d.x).toFixed(2), +(r.y - d.y).toFixed(2)];
};
const free = (items: PlotItem[], want: { x: number; y: number }) => freeSpot(items, want, { ratio: 1.5, gap: 0.16 });

describe('the size that gives everyone room', () => {
  it('may be deeper and no wider: 6 × 3 m is told 6 × 4 m, 20 × 10 ft is told 20 × 13 ft', () => {
    expect(roomier(five(6, 3), 'metric')).toEqual([6, 4]);
    expect(roomier(five(6.096, 3.048), 'imperial')!.map((v) => Math.round(v / 0.3048))).toEqual([20, 13]);
  });
});

describe('the riser', () => {
  it('goes with the drummer on Suggest positions and on a drag', () => {
    const placed = arrange(jazz);
    expect(placed.items.find((i) => i.instrument === 'drums')!.x).toBeGreaterThan(0.6);
    expect(riserOff(placed)).toEqual([0, -0.02]);
    const dr = jazz.items[0];
    const next = { ...jazz, items: jazz.items.map((i) => (i.id === dr.id ? { ...i, x: 0.2 } : i)) };
    expect(riserOff(followEdit(jazz, next, { auto: false, dragged: true, free, id: newId }).plot)).toEqual([0, -0.02]);
  });
  it('stays where it is when nobody stands on it', () => {
    const apart = { ...jazz, items: jazz.items.map((i) => (i.kind === 'riser' ? { ...i, x: 0.92, y: 0.92 } : i)) };
    expect(arrange(apart).items.find((i) => i.kind === 'riser')).toMatchObject({ x: 0.92, y: 0.92 });
  });
});

describe('a stage size taken away', () => {
  it('leaves the app’s positions the app’s: they are not said to be changed by hand', () => {
    const small = five(6, 3);
    const next = { ...small, widthM: null, depthM: null };
    const done = followEdit(small, next, { auto: true, free, id: newId }).plot;
    expect(done).toEqual(arrange(done));
  });
});

describe('red', () => {
  it('only where it is said in words, in the editor: not on the page the others read', () => {
    const p = five(4, 3);
    const { container, rerender } = render(<StagePlotView plot={p} />);
    expect(container.querySelector('[data-room="tight"]')).toBeNull();
    expect(container.querySelector('[data-room="ok"]')).toBeTruthy();
    rerender(<StagePlotView plot={p} editable />);
    expect(container.querySelector('[data-room="tight"]')).toBeTruthy();
  });
});

describe('how to move things, in the editor', () => {
  it('one short line and the "?"; the keyboard help is still read out', () => {
    const { container, getByRole, getByText, queryByText } = render(<StagePlotView plot={five(8, 6)} editable />);
    expect(getByText('Hold and drag to move. Tap to edit.')).toBeTruthy();
    expect(getByRole('button', { name: 'Help for this screen' }).getAttribute('data-academy')).toBe('rider-and-stage');
    expect(container.querySelector('.sr-only')?.textContent).toBe('With a keyboard: Tab to an item, Enter to edit it, arrow keys to move it.');
    expect(queryByText(/Saving adds the channels/)).toBeNull();
  });
});
