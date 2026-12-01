/**
 * Plan R2: a pro input list. Each channel has a stand, 48 V and a short note
 * (sensible defaults until the band changes them), the table shows them and
 * the list goes to the console as CSV.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const shared = vi.hoisted(() => ({ calls: [] as { blob: Blob; name: string }[] }));
vi.mock('@/lib/nativeFiles', () => ({
  shareFile: async (blob: Blob, name: string) => {
    shared.calls.push({ blob, name });
    return 'downloaded';
  },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { InputListEditor } from '../InputListEditor';
import { InputListTable, shareInputListCsv } from '../RiderParts';
import type { InputChannel } from '@/lib/stagePlot';

afterEach(() => {
  cleanup();
  shared.calls.length = 0;
});

const inputs: InputChannel[] = [
  { id: 'c1', source: 'Lead vox', mic: 'Beta 58', kind: 'mic', who: 'Leo' },
  { id: 'c2', source: 'OH L', mic: 'C414', kind: 'mic', who: 'Marta' },
];

const readBlob = (b: Blob) =>
  new Promise<string>((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.readAsText(b);
  });

describe('pro input list', () => {
  it('editor: stand, 48 V and notes per channel, saved apart from the channels', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(<InputListEditor eventTitle="Rooftop" inputs={inputs} people={['Leo']} onCancel={vi.fn()} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit channel 1' }));
    const stands = screen.getByRole('group', { name: 'Stand' });
    expect(within(stands).getByRole('button', { name: 'Tall' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(stands).getByRole('button', { name: 'Short' }));
    const phantom = screen.getByRole('switch', { name: '48V phantom power' });
    expect(phantom.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(phantom);
    fireEvent.change(screen.getByLabelText('NOTES'), { target: { value: 'Boom, low' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'SAVE LIST' }));
    });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual(inputs);
    expect(onSave.mock.calls[0][1]).toEqual({ c1: { stand: 'short', phantom: true, notes: 'Boom, low' } });
  });

  it('editor: changing only a detail counts as a change', async () => {
    render(<InputListEditor eventTitle="Rooftop" inputs={inputs} details={{}} people={[]} onCancel={vi.fn()} onSave={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit channel 2' }));
    fireEvent.click(screen.getByRole('switch', { name: '48V phantom power' }));
    fireEvent.click(screen.getByRole('button', { name: 'CANCEL' }));
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
  });

  it('table: stand, 48 V and the note under each source', () => {
    render(<InputListTable inputs={inputs} details={{ c1: { notes: 'Boom, low' } }} />);
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Tall stand')).toBeTruthy();
    expect(within(rows[1]).getByText('Boom, low')).toBeTruthy();
    expect(within(rows[1]).queryByText('48V')).toBeNull();
    expect(within(rows[2]).getByText('48V')).toBeTruthy();
  });

  it('table: the mic name stays on one line next to a long note (iPad landscape split)', () => {
    render(<InputListTable inputs={inputs} details={{ c1: { notes: 'Inside the kick, port side, angled to the beater' } }} />);
    const mic = screen.getByText('BETA 58');
    expect(mic.className).toContain('whitespace-nowrap');
  });

  it('CSV for the console, named after the gig', async () => {
    await shareInputListCsv(inputs, { c1: { stand: 'short' } }, 'Rooftop Party', (s) => s);
    expect(shared.calls).toHaveLength(1);
    expect(shared.calls[0].name).toBe('Rooftop Party - input list.csv');
    expect(shared.calls[0].blob.type).toBe('text/csv;charset=utf-8');
    const text = (await readBlob(shared.calls[0].blob)).replace(/^﻿/, '');
    expect(text.split('\r\n').slice(0, 3)).toEqual([
      'CH,SOURCE,MIC / DI,STAND,48V,WHO,NOTES',
      '1,Lead vox,Beta 58,Short,,Leo,',
      '2,OH L,C414,Tall,Yes,Marta,',
    ]);
  });
});
