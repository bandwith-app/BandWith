import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';

const output = vi.hoisted(() => ({ kind: 'bluetooth', name: 'Buds' }));
vi.mock('@/lib/audioOutput', () => ({ currentAudioOutput: vi.fn(async () => output), onAudioOutputChange: () => () => {} }));

import TrackStatusLine from '../TrackStatusLine';
import { noteKnown, noteMeasured, noteStart, resetTrackStatus, setTrackClock } from '@/lib/trackStatus';

/** Our clock and the file, moved by hand: the file `behind` ms late. */
let want = 0;
let behind = 0;
const run = (ms: number) => {
  for (let t = 0; t < ms; t += 250) {
    want += 250;
    act(() => void vi.advanceTimersByTime(250));
  }
};
const line = () => screen.getByTestId('bw-track-status').firstElementChild!.textContent;
const play = async (lead: number | undefined, known: number) => {
  const el = {};
  noteKnown(known);
  noteStart(el, lead);
  await act(async () => {});
  return el;
};

beforeEach(() => {
  vi.useFakeTimers();
  resetTrackStatus();
  want = 0;
  behind = 0;
  setTrackClock(() => ({ position: want - behind, want }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the try-out status line', () => {
  it('says the output, the start and how far the file is, the worst after it settled and each stall', async () => {
    render(<TrackStatusLine />);
    await act(async () => {});
    expect(line()).toBe('delay - · no start yet');
    const el = await play(140, 0);
    noteMeasured(el, 165.4, true);
    behind = 300;
    run(750); // still starting: not the worst
    behind = 35;
    run(1000);
    expect(line()).toBe('delay - · bt · first yes · lead 140 · start 165 · now -35 · worst -35 · stalls 0');
    behind = 355;
    run(250);
    run(500);
    expect(line()).toBe('delay - · bt · first yes · lead 140 · start 165 · now -355 · worst -355 · stalls 1 (320ms)');
  });

  it('keeps the last three starts, the newest first; the screen takes no touch', async () => {
    render(<TrackStatusLine />);
    await act(async () => {});
    for (const lead of [0, 90, 120, 140]) await play(lead, lead ? 1 : 0);
    run(250);
    const rows = [...screen.getByTestId('bw-track-status').children].map((c) => c.textContent);
    expect(rows).toHaveLength(4);
    expect(rows.slice(1).map((r) => r!.match(/^\d\) .*lead (\d+)/)![1])).toEqual(['140', '120', '90']);
    expect(screen.getByTestId('bw-track-status').style.pointerEvents).toBe('none');
  });

  it('a Sync here moves our clock: no stall; nothing playing: the last figures stay', async () => {
    render(<TrackStatusLine />);
    await act(async () => {});
    await play(undefined, 1);
    run(1500);
    want += 8_000;
    run(500);
    setTrackClock(() => null);
    run(500);
    expect(line()).toBe('delay - · bt · first no · lead - · start - · now 0 · worst 0 · stalls 0');
  });
});
