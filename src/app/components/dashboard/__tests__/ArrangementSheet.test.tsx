import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { ArrangementSheet } from '../ArrangementSheet';

afterEach(cleanup);

// The chart as written: Verse · Chorus · Verse · Chorus · Solo · Chorus.
const written = ['Verse', 'Chorus', 'Verse', 'Chorus', 'Solo', 'Chorus'].map((label, i) => ({ label, section: i, start: i * 2, length: 2 }));

const sheet = (over: Partial<React.ComponentProps<typeof ArrangementSheet>> = {}) => {
  const onSave = vi.fn(async () => ({ error: null }));
  const onClose = vi.fn();
  render(<ArrangementSheet open onClose={onClose} songTitle="Hudson Line" sections={written} order={null} songHas={false} gigHas={false} onSave={onSave} {...over} />);
  return { onSave, onClose };
};
const rows = () => within(screen.getByRole('list', { name: 'Order' })).getAllByRole('listitem').map((li) => li.getAttribute('data-arr-label'));

describe('Arrangement sheet (plan S3)', () => {
  it('opens on the order played now: the chart as written, numbered', () => {
    sheet();
    expect(rows()).toEqual(['Verse', 'Chorus', 'Verse', 'Chorus', 'Solo', 'Chorus']);
  });

  it('on stage it stays dark; from the song’s editor it is as light or dark as the app', () => {
    sheet();
    expect(screen.getByRole('dialog').className).toContain('bg-sheet');
    cleanup();
    sheet({ tone: 'light' });
    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('bg-background');
    expect(dialog.outerHTML).not.toMatch(/text-white|bg-white|border-white|\bdark\b/);
  });

  it('a short version for tonight: take out the second verse and the solo, save for this gig only', async () => {
    const { onSave, onClose } = sheet();
    const list = screen.getByRole('list', { name: 'Order' });
    fireEvent.click(within(list).getAllByRole('button', { name: /^Remove Verse/ })[1]);
    fireEvent.click(within(list).getByRole('button', { name: /^Remove Solo/ }));
    expect(rows()).toEqual(['Verse', 'Chorus', 'Chorus', 'Chorus']);
    expect(screen.getByRole('radio', { name: 'Tonight only' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('gig', { v: 1, order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }, { at: 3, label: 'Chorus' }, { at: 5, label: 'Chorus' }] }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('reorders and adds: open on the chorus, one more chorus at the end; every time (the song)', async () => {
    const { onSave } = sheet();
    const list = screen.getByRole('list', { name: 'Order' });
    fireEvent.click(within(list).getAllByRole('button', { name: /^Move Chorus up/ })[0]);
    expect(rows().slice(0, 2)).toEqual(['Chorus', 'Verse']);
    fireEvent.click(within(screen.getByRole('group', { name: 'Add a section' })).getAllByRole('button', { name: 'Chorus' })[2]);
    expect(rows()).toHaveLength(7);
    fireEvent.click(screen.getByRole('radio', { name: 'Every time' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('song', expect.objectContaining({ v: 1 })));
    const saved = (onSave.mock.calls[0] as unknown as [string, { order: { at: number }[] }])[1];
    expect(saved.order.map((e) => e.at)).toEqual([1, 0, 2, 3, 4, 5, 5]);
  });

  it('"As written": tonight plays the chart as written even if the song has an arrangement; for the song it clears it', async () => {
    const a = sheet({ songHas: true, order: [1, 5] });
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    expect(rows()).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(a.onSave).toHaveBeenCalledWith('gig', { v: 1, full: true }));
    cleanup();
    const b = sheet({ songHas: true, order: [1, 5] });
    fireEvent.click(screen.getByRole('radio', { name: 'Every time' }));
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(b.onSave).toHaveBeenCalledWith('song', null));
  });

  it('tonight as written with nothing on the song: no override is stored', async () => {
    const { onSave } = sheet({ gigHas: true, order: [1, 5] });
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('gig', null));
  });

  it('nothing left to play can\'t be saved; an error stays on the sheet', async () => {
    const onSave = vi.fn(async () => ({ error: new Error('offline') }));
    sheet({ order: [4], onSave });
    expect(rows()).toEqual(['Solo']);
    fireEvent.click(screen.getByRole('button', { name: /^Remove Solo/ }));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(within(screen.getByRole('group', { name: 'Add a section' })).getByRole('button', { name: 'Solo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save the arrangement. Try again.');
  });

  it('played with a backing track: the recording\'s order, nothing to change', () => {
    sheet({ backingTrack: true });
    expect(screen.getByText('Played with a backing track: the band follows the recording’s order.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): the sections on a cut track.
describe('Arrangement sheet: the sections on the track (D4)', () => {
  it('marks what a cut track plays, in its order: no "tonight", no backing-track lock; saved on the song', async () => {
    const { onSave } = sheet({ mode: 'track', backingTrack: true, gigScope: false });
    expect(screen.getByRole('dialog', { name: /Song parts on the recording/ })).toBeInTheDocument();
    expect(screen.getByText('The sections this track plays, in its order. The screens follow them and the track still plays.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByText('Played with a backing track: the band follows the recording’s order.')).toBeNull();
    const list = screen.getByRole('list', { name: 'Order' });
    fireEvent.click(within(list).getAllByRole('button', { name: /^Remove Verse/ })[0]);
    fireEvent.click(within(list).getAllByRole('button', { name: /^Remove Verse/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('song', { v: 1, order: [{ at: 1, label: 'Chorus' }, { at: 3, label: 'Chorus' }, { at: 4, label: 'Solo' }, { at: 5, label: 'Chorus' }] }));
  });

  it('"As written" on the track: nothing marked, the track plays the song as written', async () => {
    const { onSave } = sheet({ mode: 'track', order: [1, 4], gigScope: false });
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('song', null));
  });

  it('the band’s order on a song whose track has sections: "As written" is stored, tonight or every time, to beat the track’s', async () => {
    const a = sheet({ trackHas: true, order: [1, 4] });
    expect(screen.getByText('The track plays its own sections: the screens follow them.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(a.onSave).toHaveBeenCalledWith('gig', { v: 1, full: true }));
    cleanup();
    const b = sheet({ trackHas: true, order: [1, 4] });
    fireEvent.click(screen.getByRole('radio', { name: 'Every time' }));
    fireEvent.click(screen.getByRole('button', { name: 'As written' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(b.onSave).toHaveBeenCalledWith('song', { v: 1, full: true }));
  });
});
