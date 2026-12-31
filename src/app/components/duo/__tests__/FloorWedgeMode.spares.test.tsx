import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { computePosture, updatePosture, SETTLE_MS } from '@/lib/posture';
import { FloorWedgeMode } from '../modes/FloorWedgeMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// The wedge is the Laptop pose's.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' })));
  act(() => void vi.advanceTimersByTime(SETTLE_MS));
  vi.useRealTimers();
});
afterEach(() => {
  cleanup();
  act(() => updatePosture(computePosture({ viewport: { w: 393, h: 852 } })));
});

const songs = [
  { title: 'Paper Boats', setNumber: 1 },
  { title: 'Harbor Lights', setNumber: 1 },
  { title: 'Night Ferry', setNumber: 2, spare: true },
];

describe('the floor wedge and the Spares (366), with nothing struck off', () => {
  it('Next and the pedal stop before them', () => {
    const at = vi.fn();
    render(<FloorWedgeMode songs={songs} onIndexChange={at} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    expect(at).toHaveBeenLastCalledWith(1);
    expect(screen.getByRole('button', { name: 'Next song' })).toBeDisabled();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(at).toHaveBeenCalledTimes(1);
  });

  it('from a spare that was called, Next goes back to the set', () => {
    const at = vi.fn();
    render(<FloorWedgeMode songs={songs} initialIndex={2} onIndexChange={at} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    expect(at).toHaveBeenLastCalledWith(1);
  });
});
