import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { audioKey } from '@/lib/tempoMap';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
});

const url = 'https://cdn.example.com/b1/paper-boats.mp3';
const tempoMap = { v: 1, audio: audioKey(url), source: 'click', segments: [{ at: 1_000, bpm: 96.4 }, { at: 60_000, bpm: 95.7 }] };
const song: StageSong = { id: 'r1', songId: 's1', title: 'Paper Boats', key: 'C', bpm: 96, lyrics: '[C]Paper boats on the [G]river', audio: url, firstDownbeatMs: 1_000, tempoMap };

/** The beat light started by hand, before any Play. */
function press(of: StageSong) {
  const setOn = vi.fn();
  const live: StageLiveControls = {
    index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
    isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), click: { state: null, mine: true, offset: 0, setOn },
  };
  render(<StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Tue 17 Nov" date="2026-11-17" steps={[]} songs={[of]} live={live} onClose={vi.fn()} />);
  fireEvent.click(within(screen.getByRole('tablist', { name: 'Setlist' })).getAllByRole('tab')[1]);
  fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
  fireEvent.click(screen.getByRole('button', { name: /^Start the beat light/ }));
  return setOn;
}

describe('the beat light started by hand', () => {
  it("ticks at the recording's own tempo when the song has its tempo map, as the count-in does", () => {
    expect(press(song)).toHaveBeenCalledWith(true, expect.objectContaining({ bpm: 96.4 }));
  });

  it('a map made on another file, or none: the BPM of the song', () => {
    expect(press({ ...song, audio: 'https://cdn.example.com/b1/another.mp3' })).toHaveBeenCalledWith(true, expect.objectContaining({ bpm: 96 }));
    cleanup();
    expect(press({ ...song, tempoMap: undefined })).toHaveBeenCalledWith(true, expect.objectContaining({ bpm: 96 }));
  });
});
