import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { SetBlocks } from '../SetBlocks';

// Owner 12-12: "it should be possible to move songs between sets, it happens
// often". Each song row of an editable setlist has ⇄, which offers the other
// sets and a new set.
afterEach(cleanup);

const sets = [
  { uid: 'a', songs: [{ uid: 'u1', title: 'Superstition' }, { uid: 'u2', title: 'September' }] },
  { uid: 'b', songs: [{ uid: 'u3', title: 'Valerie' }] },
];

describe('SetBlocks · move a song to another set', () => {
  it('⇄ on a song offers the other sets and a new set, and moves it there', () => {
    const onMoveSong = vi.fn();
    render(<SetBlocks sets={sets} canEdit onMoveSong={onMoveSong} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move September to another set' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).queryByText('Set 1')).toBeNull();
    expect(within(sheet).getByText('Set 3, at the end')).toBeTruthy();
    fireEvent.click(within(sheet).getByText('Set 2'));
    expect(onMoveSong).toHaveBeenCalledWith('u2', 'b');
  });

  it('a new set for it, when its set keeps other songs', () => {
    const onMoveSong = vi.fn();
    render(<SetBlocks sets={sets} canEdit onMoveSong={onMoveSong} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move Superstition to another set' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByText('New set'));
    expect(onMoveSong).toHaveBeenCalledWith('u1', null);
  });

  it('the only song of a set can go to another set, not to a new one', () => {
    render(<SetBlocks sets={sets} canEdit onMoveSong={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move Valerie to another set' }));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText('Set 1')).toBeTruthy();
    expect(within(sheet).queryByText('New set')).toBeNull();
  });

  it('a gig’s setlist: a tap opens the song while editing, and the hint says so; the Repertoire’s editor does not', () => {
    const onOpenSong = vi.fn();
    const { rerender } = render(<SetBlocks sets={sets} canEdit onMoveSong={vi.fn()} onOpenSong={onOpenSong} openWhileEditing />);
    expect(screen.getByText('Tap a song to open it, long-press and drag to reorder')).toBeTruthy();
    fireEvent.click(screen.getByText('September').closest('button')!);
    expect(onOpenSong.mock.calls[0][0]).toEqual(sets[0].songs[1]);
    rerender(<SetBlocks sets={sets} canEdit onMoveSong={vi.fn()} onOpenSong={onOpenSong} />);
    fireEvent.click(screen.getByText('September'));
    expect(onOpenSong).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Long-press a song and drag to reorder')).toBeTruthy();
  });

  // 366: the Spares are not a set, so they don't count in the new set's number.
  it('with Spares, the new set takes the next set number', () => {
    render(<SetBlocks sets={[...sets, { uid: 'z', songs: [{ uid: 'u9', title: 'Treasure' }], spare: true }]} canEdit onMoveSong={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Move September to another set' }));
    expect(within(screen.getByRole('dialog')).getByText('Set 3, at the end')).toBeTruthy();
  });

  it('no ⇄ for members, or for a single song alone in a single set', () => {
    const { rerender } = render(<SetBlocks sets={sets} canEdit={false} onMoveSong={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /to another set/ })).toBeNull();
    rerender(<SetBlocks sets={[{ uid: 'a', songs: [{ uid: 'u1', title: 'Superstition' }] }]} canEdit onMoveSong={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /to another set/ })).toBeNull();
  });
});
