/**
 * Plan R7: monitor mixes on the Rider & stage page. A card (mix #, wedge or
 * IEM, who, what they want), an editor sheet, and the mix number on the
 * wedges and IEM packs of the plot.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { MonitorMixesCard, MonitorMixesSheet } from '../MonitorMixes';
import { StagePlotView } from '../StagePlotView';
import type { InputChannel, MonitorMix, StagePlot } from '@/lib/stagePlot';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => cleanup());

const plot: StagePlot = {
  id: 'full',
  name: 'Full band',
  widthM: 7.3,
  depthM: 4.9,
  items: [
    { id: 'vx', kind: 'player', code: 'VX', label: 'Lead vox', x: 0.5, y: 0.66, lead: true },
    { id: 'ky', kind: 'player', code: 'KY', label: 'Keys', x: 0.2, y: 0.66 },
    { id: 'w-ky', kind: 'wedge', x: 0.2, y: 0.9 },
    { id: 'w-vx', kind: 'wedge', x: 0.5, y: 0.92 },
    { id: 'iem-dr', kind: 'iem', x: 0.6, y: 0.25, label: 'Marta' },
  ],
};
const inputs: InputChannel[] = [
  { id: 'c1', source: 'Keys L', mic: 'DI', kind: 'di', who: 'Lena', itemId: 'ky' },
  { id: 'c2', source: 'Lead vox', mic: 'Beta 58', kind: 'mic', who: 'Leo', itemId: 'vx' },
];
const mixes: MonitorMix[] = [
  { id: 'm1', kind: 'wedge', who: 'Leo', wants: 'More vox, kick', itemIds: ['w-vx'] },
  { id: 'm2', kind: 'iem', who: 'Marta', wants: 'Click, bass', itemIds: ['iem-dr'] },
];

describe('monitor mixes card', () => {
  it('lists mix #, wedge or IEM, who and what they want', () => {
    render(<MonitorMixesCard mixes={mixes} isAdmin={false} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('1')).toBeTruthy();
    expect(within(rows[0]).getByText('WEDGE')).toBeTruthy();
    expect(within(rows[0]).getByText('Leo')).toBeTruthy();
    expect(within(rows[0]).getByText('More vox, kick')).toBeTruthy();
    expect(within(rows[1]).getByText('IEM')).toBeTruthy();
    expect(within(rows[1]).getByText('Click, bass')).toBeTruthy();
  });

  it('empty: admins get a hint, members nothing', () => {
    const { container, rerender } = render(<MonitorMixesCard mixes={[]} isAdmin />);
    expect(screen.getByText('Who hears what: one line per wedge mix or in-ear mix.')).toBeTruthy();
    rerender(<MonitorMixesCard mixes={[]} isAdmin={false} />);
    expect(container.textContent).toBe('');
  });
});

describe('monitor mixes editor', () => {
  it('adds a mix, with who and what they want, and saves the list', async () => {
    const onSave = vi.fn(async (_m: MonitorMix[]) => true);
    render(<MonitorMixesSheet open mixes={[]} plots={[plot]} inputs={inputs} people={['Leo', 'Lena']} onClose={vi.fn()} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'ADD MIX' }));
    fireEvent.change(screen.getByLabelText('Mix 1: who'), { target: { value: 'Leo' } });
    fireEvent.change(screen.getByLabelText('Mix 1: what they want'), { target: { value: 'More vox, kick' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mix 1: IEM' }));
    fireEvent.click(screen.getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const saved = onSave.mock.calls[0][0];
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ kind: 'iem', who: 'Leo', wants: 'More vox, kick', itemIds: [] });
  });

  it('builds the list from the plot: a mix per wedge and IEM pack', () => {
    render(<MonitorMixesSheet open mixes={[]} plots={[plot]} inputs={inputs} people={[]} onClose={vi.fn()} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'BUILD FROM THE PLOT' }));
    expect((screen.getByLabelText('Mix 1: who') as HTMLInputElement).value).toBe('Lena');
    expect((screen.getByLabelText('Mix 2: who') as HTMLInputElement).value).toBe('Leo');
    expect((screen.getByLabelText('Mix 3: who') as HTMLInputElement).value).toBe('Marta');
    expect(screen.getByRole('button', { name: 'Mix 3: IEM' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('links a mix to a monitor on the plot; a monitor carries one mix at a time', async () => {
    const onSave = vi.fn(async (_m: MonitorMix[]) => true);
    render(<MonitorMixesSheet open mixes={mixes} plots={[plot]} inputs={inputs} people={[]} onClose={vi.fn()} onSave={onSave} />);
    // Mix 1 (a wedge mix) offers the two wedges, left to right; the IEM pack belongs to IEM mixes.
    const row = screen.getByRole('group', { name: 'Mix 1' });
    const second = within(row).getByRole('button', { name: 'Wedge 2' });
    expect(second.getAttribute('aria-pressed')).toBe('true');
    expect(within(row).queryByRole('button', { name: /IEM · Marta/ })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Wedge 1' }));
    fireEvent.click(second);
    fireEvent.click(screen.getByRole('button', { name: 'SAVE' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0][0].itemIds).toEqual(['w-ky']);
  });

  it('removing a mix renumbers the ones after it', () => {
    render(<MonitorMixesSheet open mixes={mixes} plots={[plot]} inputs={inputs} people={[]} onClose={vi.fn()} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove mix 1' }));
    expect((screen.getByLabelText('Mix 1: who') as HTMLInputElement).value).toBe('Marta');
    expect(screen.queryByLabelText('Mix 2: who')).toBeNull();
  });
});

describe('the plot carries the mix number', () => {
  it('on its wedge and on its IEM pack, not on the others', () => {
    render(<StagePlotView plot={plot} inputs={inputs} mixes={mixes} units="imperial" />);
    expect(screen.getByText('M1')).toBeTruthy();
    expect(screen.getByText('M2')).toBeTruthy();
    expect(screen.queryByText('M3')).toBeNull();
  });

  // Demo plot: Leo's IEM pack sits just left of the lead vocal; a badge on its right covered "Lead vox".
  it('sits on the outer side of its monitor, away from the centre of the stage', () => {
    const left: StagePlot = { ...plot, items: [...plot.items, { id: 'iem-vx', kind: 'iem', x: 0.36, y: 0.84, label: 'Leo' }] };
    const withLeft: MonitorMix[] = [...mixes, { id: 'm3', kind: 'iem', who: 'Leo', wants: 'Full mix', itemIds: ['iem-vx'] }];
    render(<StagePlotView plot={left} inputs={inputs} mixes={withLeft} units="imperial" />);
    // Left of centre: the badge hangs off the mark's left edge.
    expect(screen.getByText('M3').className).toContain('right-full');
    expect(screen.getByText('M3').className).not.toContain('left-full');
    // Centre and right of centre: off the right edge, as before.
    expect(screen.getByText('M1').className).toContain('left-full');
    expect(screen.getByText('M2').className).toContain('left-full');
  });

  it('no badge without mixes', () => {
    render(<StagePlotView plot={plot} inputs={inputs} units="imperial" />);
    expect(screen.queryByText('M1')).toBeNull();
  });
});
