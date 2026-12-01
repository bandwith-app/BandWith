/**
 * Plan R4: a plot a venue can act on. Channel numbers on each item (from the
 * input list), stage right / left, and four new things to place: a riser
 * with its size and height, a power drop (outlets, amps), a mic stand and an
 * IEM pack. Same finger and keyboard editing as the other items.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StagePlotView } from '../StagePlotView';
import type { InputChannel, StagePlot } from '@/lib/stagePlot';

afterEach(() => cleanup());

const start: StagePlot = {
  id: 'p1',
  name: 'Full band',
  widthM: 7.3,
  depthM: 4.9,
  items: [
    { id: 'dr', kind: 'player', code: 'DR', label: 'Drums', x: 0.5, y: 0.3, instrument: 'drums' },
    { id: 'r1', kind: 'riser', x: 0.5, y: 0.3, widthM: 2.4, depthM: 2.4, heightM: 0.3 },
  ],
};
const inputs: InputChannel[] = [
  { id: 'a', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: '', itemId: 'dr' },
  { id: 'b', source: 'Snare', mic: 'SM57', kind: 'mic', who: '', itemId: 'dr' },
  { id: 'c', source: 'OH L', mic: 'C414', kind: 'mic', who: '', itemId: 'dr' },
];

let latest: StagePlot = start;
const Harness: React.FC = () => {
  const [plot, setPlot] = useState(start);
  latest = plot;
  return <StagePlotView plot={plot} editable onChange={setPlot} inputs={inputs} units="imperial" />;
};
const stage = () => within(screen.getByRole('group', { name: /Stage plot/ }));

describe('stage plot a venue can act on', () => {
  it('shows each item’s desk channels, stage right and left, and the riser with its size', () => {
    render(<StagePlotView plot={start} inputs={inputs} units="imperial" />);
    expect(screen.getByText('1–3')).toBeTruthy();
    expect(screen.getByText('SR')).toBeTruthy();
    expect(screen.getByText('SL')).toBeTruthy();
    expect(screen.getByText('RISER 8 × 8 ft · 1 ft')).toBeTruthy();
  });

  it('adds a power drop with outlets and amps, edited in place', () => {
    render(<Harness />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Add gear' })).getByRole('button', { name: 'Power drop' }));
    const added = latest.items[latest.items.length - 1]!;
    expect(added).toMatchObject({ kind: 'power', count: 2, amps: 20 });
    fireEvent.change(screen.getByLabelText('Outlets'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Amps'), { target: { value: '30' } });
    expect(latest.items[latest.items.length - 1]).toMatchObject({ count: 4, amps: 30 });
    expect(stage().getByRole('button', { name: /Power drop/ })).toBeTruthy();
  });

  it('a riser’s size and height are typed in the band’s units and kept in meters', () => {
    render(<Harness />);
    fireEvent.click(stage().getByRole('button', { name: /Riser/ }));
    fireEvent.change(screen.getByLabelText('Riser width (ft)'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Riser height (ft)'), { target: { value: '2' } });
    const riser = latest.items.find((i) => i.kind === 'riser')!;
    expect(riser.widthM).toBeCloseTo(3.048, 2);
    expect(riser.heightM).toBeCloseTo(0.61, 2);
  });

  it('mic stands and IEM packs are placed and named like the rest', () => {
    render(<Harness />);
    const gear = within(screen.getByRole('group', { name: 'Add gear' }));
    fireEvent.click(gear.getByRole('button', { name: 'Mic stand' }));
    fireEvent.click(gear.getByRole('button', { name: 'IEM pack' }));
    fireEvent.change(screen.getByLabelText('Caption'), { target: { value: 'Leo' } });
    expect(latest.items.map((i) => i.kind)).toEqual(['player', 'riser', 'stand', 'iem']);
    expect(latest.items[latest.items.length - 1]!.label).toBe('Leo');
    expect(stage().getByRole('button', { name: /IEM pack · Leo/ })).toBeTruthy();
  });
});
