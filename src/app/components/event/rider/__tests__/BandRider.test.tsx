import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { BandRiderNote } from '../BandRiderNote';
import { GigChangesSheet } from '../BandRider';
import type { GigToUpdate } from '@/lib/services/bandStage';
import { asStageData } from '@/lib/stagePlot';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

describe('gig page: the band rider note (plan R6)', () => {
  it('says how this gig differs from the band rider, and which', () => {
    render(<BandRiderNote exists changes={['plot', 'brings']} onSave={vi.fn()} />);
    expect(screen.getByText('2 differences from the band rider')).toBeTruthy();
    expect(screen.getByText('Stage plot · Band brings')).toBeTruthy();
  });

  it('one change reads in the singular; none offers nothing to save', () => {
    const { rerender } = render(<BandRiderNote exists changes={['inputs']} onSave={vi.fn()} />);
    expect(screen.getByText('1 difference from the band rider')).toBeTruthy();
    rerender(<BandRiderNote exists changes={[]} onSave={vi.fn()} />);
    expect(screen.getByText('Same as the band rider')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'SAVE AS BAND RIDER' })).toBeNull();
  });

  it('no band rider yet: saves this gig as the band rider right away', async () => {
    const onSave = vi.fn(async () => true);
    render(<BandRiderNote exists={false} changes={[]} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'SAVE AS BAND RIDER' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it('replacing an existing band rider asks first', async () => {
    const onSave = vi.fn(async () => true);
    render(<BandRiderNote exists changes={['mixer']} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'SAVE AS BAND RIDER' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByText('Replace the band rider?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'REPLACE' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });
});

const gig = (n: number, over: Partial<GigToUpdate> = {}): GigToUpdate => ({
  eventId: `g${n}`,
  title: ['Brooklyn Bowl', 'Hudson Valley Wedding', 'Mercury Lounge'][n],
  date: `2026-12-1${n}`,
  venue: 'New York',
  stage: asStageData(null),
  changes: ['inputs'],
  rider: null,
  ...over,
});

describe('a coming gig that differs from the band rider', () => {
  const band = asStageData({ inputs: [{ id: 'ch-1', name: 'Kick', mic: 'mic', who: '' }], band_brings: ['PA'] });
  const show = (g: GigToUpdate, onApply = vi.fn(async (): Promise<{ error: Error | null; newVersion: number | null }> => ({ error: null, newVersion: null }))) => {
    const fns = { onApply, onDone: vi.fn(), onClose: vi.fn() };
    render(<GigChangesSheet gig={g} band={band} units="imperial" {...fns} />);
    return fns;
  };

  it('says what differs, and Keep leaves it alone', async () => {
    const stage = { ...band, inputs: [], bandBrings: ['PA', 'Lights'] };
    const { onApply, onClose } = show(gig(0, { stage, changes: ['inputs', 'brings'] }));
    expect(screen.getByText('Brooklyn Bowl')).toBeTruthy();
    expect(screen.getByText('2 differences from the band rider')).toBeTruthy();
    expect(screen.getByText('0 here, 1 in the band rider')).toBeTruthy();
    expect(screen.getByText('Also Lights')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep its changes' }));
    expect(onClose).toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('a rider already sent: says it makes a new version to send again', async () => {
    const g = gig(1, { rider: { id: 'r1', version: 3, status: 'viewed', sent: true } });
    const { onDone } = show(g, vi.fn(async () => ({ error: null, newVersion: 4 })));
    expect(screen.getByText('The venue has v3. Using the band rider removes these changes and makes v4, to send again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use the band rider' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(g, 4));
  });

  it('a failed update stays on the gig and says so', async () => {
    const { onDone } = show(gig(0), vi.fn(async () => ({ error: new Error('offline'), newVersion: null })));
    fireEvent.click(screen.getByRole('button', { name: 'Use the band rider' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
});
