import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));

import { BandRiderNote } from '../BandRiderNote';
import { UpdateGigsSheet } from '../BandRider';
import type { GigToUpdate } from '@/lib/services/bandStage';
import { asStageData } from '@/lib/stagePlot';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

describe('gig page: the band rider note (plan R6)', () => {
  it('says how many changes this gig has, and which', () => {
    render(<BandRiderNote exists changes={['plot', 'brings']} onSave={vi.fn()} />);
    expect(screen.getByText('2 changes for this gig')).toBeTruthy();
    expect(screen.getByText('Stage plot · Band brings')).toBeTruthy();
  });

  it('one change reads in the singular; none offers nothing to save', () => {
    const { rerender } = render(<BandRiderNote exists changes={['inputs']} onSave={vi.fn()} />);
    expect(screen.getByText('1 change for this gig')).toBeTruthy();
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

describe('"Update gigs coming up" asks gig by gig (plan R6)', () => {
  it('shows one gig at a time with what differs; Skip leaves it alone', async () => {
    const onApply = vi.fn(async () => ({ error: null, newVersion: null }));
    render(<UpdateGigsSheet open gigs={[gig(0, { changes: ['plot', 'inputs'] }), gig(1)]} onApply={onApply} onClose={vi.fn()} />);
    expect(screen.getByText('Brooklyn Bowl')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(screen.getByText('Stage plot · Input list')).toBeTruthy();
    expect(screen.queryByText('Hudson Valley Wedding')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'SKIP' }));
    expect(await screen.findByText('Hudson Valley Wedding')).toBeTruthy();
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('Update rewrites that gig only, then moves to the next and sums up', async () => {
    const onApply = vi.fn(async () => ({ error: null, newVersion: null }));
    const gigs = [gig(0), gig(1)];
    render(<UpdateGigsSheet open gigs={gigs} onApply={onApply} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'UPDATE THIS GIG' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(gigs[0]));
    expect(await screen.findByText('Hudson Valley Wedding')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'SKIP' }));
    expect(await screen.findByText('1 gig updated · 1 left as it is')).toBeTruthy();
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('a rider already sent: says updating makes a new version to share again', async () => {
    const onApply = vi.fn(async () => ({ error: null, newVersion: 4 }));
    render(
      <UpdateGigsSheet
        open
        gigs={[gig(1, { rider: { id: 'r1', version: 3, status: 'viewed', sent: true } })]}
        onApply={onApply}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Rider v3 is with the venue. Updating makes v4: share it again so they see it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'UPDATE THIS GIG' }));
    expect(await screen.findByText('1 gig updated')).toBeTruthy();
    expect(screen.getByText('Hudson Valley Wedding: rider v4, to share again')).toBeTruthy();
  });

  it('a failed update stays on the gig and says so', async () => {
    const onApply = vi.fn(async () => ({ error: new Error('offline'), newVersion: null }));
    render(<UpdateGigsSheet open gigs={[gig(0)]} onApply={onApply} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'UPDATE THIS GIG' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Brooklyn Bowl')).toBeTruthy();
  });
});
