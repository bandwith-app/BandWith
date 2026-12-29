// Android: Live opened, with the count's sound on, and nobody has pressed anything.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { watchSound } from '@/test/soundWatch';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

const song: StageSong = { id: 'r1', songId: 's1', title: 'Paper Boats', key: 'C', bpm: 96, lyrics: '[C]Paper boats on the [G]river', audio: 'https://cdn.example.com/b1/paper-boats.mp3' };

describe('Live only opened, on Android', () => {
  it('plays nothing, for who leads and for who follows', async () => {
    const heard = watchSound();
    for (const isLeader of [true, false]) {
      const live: StageLiveControls = {
        index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
        isLeader, canReorder: isLeader, move: vi.fn(), saveState: 'idle', skipped: new Set(), countIn: { state: null, mine: isLeader, offset: 0, set: vi.fn() },
      };
      render(<StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Tue 17 Nov" date="2026-11-17" steps={[]} songs={[song]} live={live} onClose={vi.fn()} />);
      await act(async () => void (await new Promise((r) => setTimeout(r, 300))));
      cleanup();
    }
    expect(heard).toEqual([]);
  });
});
