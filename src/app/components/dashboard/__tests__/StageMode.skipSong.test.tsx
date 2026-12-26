/**
 * 2.0: "Skip" was a minus on every row of Live's setlist, one tap wide, beside the grip and under a
 * thumb that scrolls, and it reaches every phone of the band. Now it is asked for first, one song at
 * a time, and Undo stays a few seconds.
 */
import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Paper Boats', key: 'C', bpm: 96 },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', key: 'D', bpm: 100 },
];
const select = vi.fn();
function Live({ canStrike = true, words = false }: { canStrike?: boolean; words?: boolean }) {
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const live = {
    index: 0, select, go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true, isLeader: canStrike, canReorder: canStrike,
    move: vi.fn(), saveState: 'idle', skipped, canStrike,
    toggleSkip: (i: number) => setSkipped((v) => { const n = new Set(v); const id = songs[i].id!; if (n.has(id)) n.delete(id); else n.add(id); return n; }),
  } as unknown as StageLiveControls;
  return <StageMode title="Rooftop Session" dateLabel="Fri 27 Nov" steps={[]} songs={words ? songs.map((s) => ({ ...s, lyrics: 'Lanterns in the rain' })) : songs} live={live} onClose={vi.fn()} />;
}
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  select.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Skip a song', () => {
  it('no way to skip on the rows until it is asked; then one song, and the rows are clean again', () => {
    render(<Live />);
    expect(button(/^(Skip|Strike) .*tonight/)).toBeNull();
    tap('Skip a song');
    tap('Skip Low Tide in Red Hook tonight');
    expect(button('Skip Paper Boats tonight')).toBeNull();
    expect(button('Bring back Low Tide in Red Hook')).toBeTruthy();
    expect(select).not.toHaveBeenCalled();
  });

  it('says it is for everyone, and Undo puts the song back; after a few seconds only Bring back is left', () => {
    vi.useFakeTimers();
    render(<Live />);
    tap('Skip a song');
    tap('Skip Paper Boats tonight');
    expect(screen.getByText('Paper Boats skipped tonight, for everyone')).toHaveAttribute('role', 'status');
    fireEvent.click(screen.getByRole('button', { name: 'Paper Boats skipped tonight, for everyone · Undo' }));
    expect(button('Bring back Paper Boats')).toBeNull();
    tap('Skip a song');
    tap('Skip Paper Boats tonight');
    act(() => void vi.advanceTimersByTime(8_100));
    expect(screen.queryByRole('button', { name: /· Undo$/ })).toBeNull();
    expect(button('Bring back Paper Boats')).toBeTruthy();
  });

  it('a song opened meanwhile: nobody is asking to skip any more, and a tap on a row opens it', () => {
    render(<Live words />);
    // The two tabs: the setlist, the song.
    const view = (n: number) => fireEvent.click(within(screen.getByRole('tablist', { name: 'Setlist' })).getAllByRole('tab')[n]);
    view(0);
    tap('Skip a song');
    view(1);
    view(0);
    expect(button('Cancel')).toBeNull();
    expect(button('Skip Low Tide in Red Hook tonight')).toBeNull();
    tap('Go to Low Tide in Red Hook');
    expect(select).toHaveBeenCalledWith(1);
    expect(screen.queryByText(/skipped tonight/)).toBeNull();
  });

  it('Cancel leaves everything as it was; a member has none of it', () => {
    render(<Live />);
    tap('Skip a song');
    tap('Cancel');
    expect(button('Skip Paper Boats tonight')).toBeNull();
    cleanup();
    render(<Live canStrike={false} />);
    expect(button('Skip a song')).toBeNull();
  });
});
