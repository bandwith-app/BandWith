/**
 * Case 248 (12-20 feedback, L-C3): "3 songs aren't ready for Live" listed
 * what was missing, but no row could be opened. Now each song has Open, and
 * each fix opens that song on its step.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';
import { SetlistReadinessRow } from '../LiveReadiness';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';
import { lyricsHash } from '@/lib/lineTiming';

afterEach(cleanup);

// Valerie: tempo and bar 1 set, line timing made for older words. Ferry Lights: no tempo.
const valerie = {
  songId: 'song-valerie',
  title: 'Valerie',
  bpm: 120,
  lyrics: rowThenLines.lyrics,
  audio: 'band/s1/valerie.m4a',
  firstDownbeatMs: 0,
  duration: '0:30',
  lineTiming: { v: 1, hash: lyricsHash('Other words'), at: [0], mode: 'tap' },
};
const ferry = { songId: 'song-ferry', title: 'Ferry Lights', lyrics: rowThenLines.lyrics, duration: '3:40' };

describe('"2 songs aren’t ready for Live": each row opens its song (case 248)', () => {
  it('Open on a row opens that song on the step of its first fix, and the sheet closes', async () => {
    const onOpen = vi.fn();
    render(<SetlistReadinessRow songs={[valerie, ferry]} isAdmin onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /2 songs aren’t ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Open Valerie' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ songId: 'song-valerie' }), 'lines');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Ready for Live/ })).toBeNull());
  });

  it('a fix in the list opens the song on that step', () => {
    const onOpen = vi.fn();
    render(<SetlistReadinessRow songs={[valerie, ferry]} isAdmin onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /2 songs aren’t ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    const ferryRow = within(sheet).getByText('Ferry Lights').closest('li') as HTMLElement;
    fireEvent.click(within(ferryRow).getByRole('button', { name: 'Set the tempo: tap it or take it from the recording.' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ songId: 'song-ferry' }), 'tempo');
  });

  it('no tempo and lines to time again: the lyrics wait for the tempo, no way to a row that is off', () => {
    const onOpen = vi.fn();
    render(<SetlistReadinessRow songs={[{ ...valerie, bpm: null }]} isAdmin onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /1 song isn’t ready for Live/ }));
    const sheet = screen.getByRole('dialog', { name: /Ready for Live/ });
    expect(within(sheet).getByText('Set the tempo first.')).toBeTruthy();
    expect(within(sheet).queryByRole('button', { name: /Time the lyrics again/ })).toBeNull();
    expect(within(sheet).getByRole('button', { name: /^Set the tempo: tap it/ })).toBeTruthy();
  });

  it('members can open the song too (to see it, or tell the admin)', () => {
    const onOpen = vi.fn();
    render(<SetlistReadinessRow songs={[valerie]} isAdmin={false} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: /1 song isn’t ready for Live/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: /Ready for Live/ })).getByRole('button', { name: 'Open Valerie' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ songId: 'song-valerie' }), 'lines');
  });
});
