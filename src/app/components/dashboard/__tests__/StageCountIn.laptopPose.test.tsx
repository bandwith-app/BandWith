import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

// Laptop pose (the iPhone Duo folded like a laptop): the count-in strip sits
// whole on the Display, nothing on the fold (device pass 11-24: the full-screen
// countdown was centred across it). The Deck keeps its own Stop.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageCountInOverlay } from '../StageCountIn';
import { COUNTIN_LEAD_MS, startCountIn } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import { onOutsideStop } from '@/lib/outsideSound';

// The stylesheet as written (CSS imports are stubbed in the test runner).
const FS = 'node:fs';
const readStageCss = async (): Promise<string> => {
  const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return readFileSync(`${cwd}/src/styles/stage.css`, 'utf8');
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function countdown(canStop: boolean, roomy = false) {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
  const now = performance.timeOrigin + performance.now();
  const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now });
  render(<StageCountInOverlay state={state} offset={0} title="Harbor Lights" accent="#d4ff3a" canStop={canStop} onStop={() => {}} roomy={roomy} />);
  act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
  return screen.getByRole('dialog', { name: 'Count-in · Harbor Lights' });
}

describe('Count-in in Laptop pose: the strip on the Display, the Deck free', () => {
  it('the song, the number and the button are all in the strip', () => {
    const layer = countdown(true);
    expect(layer).toContainElement(screen.getByTestId('countin-number'));
    expect(layer).toContainElement(screen.getByText('Harbor Lights'));
    expect(layer).toContainElement(screen.getByRole('button', { name: 'Stop the count-in' }));
  });

  it('stage.css: the strip starts below the offline bar and never grows past the Display', async () => {
    const css = (await readStageCss()).replace(/\s+/g, ' ');
    const rule = (selector: string) => {
      const at = css.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf('}', at));
    };
    // One rule for the strip and for its unseen copy, which keeps the room for it before Play.
    const strip = rule(':root[data-bw-posture="tabletop"] :is(.bw-countin, .bw-countin-ahead)');
    expect(strip).toContain('max-height: var(--bw-display-h)');
    // Below the offline bar while it shows, as the wedge's Display.
    expect(strip).toContain('var(--bw-stage-display-top');
    // Nothing to read (the floor wedge): the count fills the Display.
    expect(rule(':root[data-bw-posture="tabletop"] .bw-countin[data-roomy]')).toContain('height: var(--bw-display-h)');
    // The wedge's Display: at the bar's real bottom (the inset the bar pads by + its strip), not a fixed number.
    expect(rule(':root[data-bw-status-block] .bw-fold-split--stage .bw-fold-display')).toContain('padding-top: var(--bw-stage-display-top)');
    const top = rule(':root[data-bw-status-block]');
    expect(top).toContain('--bw-bar-bottom: calc(var(--safe-top-inset, 0px) + var(--offline-h, 0px))');
    expect(top).toContain('--bw-stage-display-top:');
  });
});

describe('A count is the only thing heard (review 12-26)', () => {
  it('a YouTube video left playing beside Live stops when the count starts', () => {
    const stop = vi.fn();
    const off = onOutsideStop(stop);
    countdown(true);
    expect(stop).toHaveBeenCalledTimes(1);
    off();
  });
});
