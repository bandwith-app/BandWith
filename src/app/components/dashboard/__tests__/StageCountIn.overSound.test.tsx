import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

const scheduler = vi.hoisted(() => vi.fn((_due: unknown) => () => {}));
vi.mock('@/lib/liveAudio', async (orig) => ({ ...(await orig<object>()), startAudioScheduler: scheduler }));
vi.mock('@/lib/appFlags', async (orig) => ({ ...(await orig<object>()), useFlag: () => true }));
vi.mock('@/lib/countInPrefs', async (orig) => ({ ...(await orig<object>()), countInAudible: () => true }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), selection: vi.fn() } }));

import { startCountIn } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import { StageCountInOverlay } from '../StageCountIn';

const open = (ago: number) => {
  const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: Date.now() - ago });
  render(<StageCountInOverlay state={state} offset={0} accent="#000" canStop={false} onStop={vi.fn()} />);
};

// Live opened again after a count: its state is still there, and it took the sound from other apps for nothing.
describe('the count’s sound in Live', () => {
  afterEach(() => {
    cleanup();
    scheduler.mockClear();
  });

  it('a count still to come is scheduled', () => {
    open(0);
    expect(scheduler).toHaveBeenCalled();
  });

  it('a count that is over asks for nothing', () => {
    open(60_000);
    expect(scheduler).not.toHaveBeenCalled();
  });
});
