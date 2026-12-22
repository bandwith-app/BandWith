import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), light: vi.fn(), medium: vi.fn(), success: vi.fn(), warning: vi.fn(), error: vi.fn(), selection: vi.fn() },
}));
const stopMusicForGood = vi.hoisted(() => vi.fn());
vi.mock('@/lib/musicPlace', () => ({ stopMusicForGood }));

import { StageMode } from '../StageMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
afterEach(cleanup);

// Leaving Practice for Live (owner, 12-22): on stage nothing of the app plays, and nothing offers to go back to it.
it('Live opened: the song playing in the app stops, with nothing to resume; Live drawn again leaves the music alone', () => {
  const stage = (title: string) => <StageMode title={title} dateLabel="Fri 27 Nov" date="2026-11-27" steps={[]} songs={[]} onClose={vi.fn()} />;
  const { rerender } = render(stage('Friday at the Bowery'));
  expect(stopMusicForGood).toHaveBeenCalledTimes(1);
  rerender(stage('Friday at the Bowery, late'));
  expect(stopMusicForGood).toHaveBeenCalledTimes(1);
});
