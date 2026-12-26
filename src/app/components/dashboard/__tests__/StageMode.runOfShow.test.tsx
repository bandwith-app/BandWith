import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
});

// Made-up set for a Hoboken bar gig.
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', lyrics: '[C]Walking down to [F]Canal Street' },
  { id: 'r2', songId: 's2', title: 'Harbor Lights', key: 'G', lyrics: '[G]Harbor lights are [D]calling' },
  { id: 'r3', songId: 's3', title: 'Washington Street', key: 'D', lyrics: '[D]Down on Washington' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: false,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  ...over,
});

import { stageStepsFor } from '../StageMode';

const steps = [
  { label: 'Load-in', time: '17:00', display: 'TBD' },
  { label: 'Soundcheck', time: '18:30', display: 'TBD' },
  { label: 'Show', time: '21:00', display: 'TBD' },
  { label: 'End', time: '23:30', display: 'TBD' },
];
const stage = (controls: StageLiveControls) =>
  render(<StageMode title="Rooftop Session" venue="The Loft" city="Brooklyn" dateLabel="Fri 27 Nov" date="2026-11-27" steps={steps} songs={songs} live={controls} onClose={vi.fn()} />);

describe('Live run of show by role, audit 12-15 W-8', () => {
  // Daily use trial, Dec 22 (N2): "Your call" was the soundcheck, 90 minutes after the load in.
  it('a member sees the load in first, each time by its own name', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 12, 0));
    stage(live({ isLeader: false }));
    const run = screen.getByRole('list', { name: 'Run of show' });
    expect(run.textContent).toContain('Load-in · Next step');
    expect(run.textContent).toContain('Soundcheck');
    expect(run.textContent).not.toContain('Your call');
    expect(run.querySelectorAll('li')).toHaveLength(4);
    vi.useRealTimers();
  });

  it('the leader keeps the band\'s four times', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 12, 0));
    stage(live({ isLeader: true }));
    const run = screen.getByRole('list', { name: 'Run of show' });
    expect(run.textContent).toContain('Load-in · Next step');
    expect(run.querySelectorAll('li')).toHaveLength(4);
    vi.useRealTimers();
  });

  it('a member: the one nobody set is left out', () => {
    expect(stageStepsFor([steps[0], { ...steps[1], time: undefined }, steps[2], steps[3]], true).map((s) => s.label)).toEqual(['Load-in', 'Show', 'End']);
    expect(stageStepsFor([{ ...steps[0], time: undefined }, steps[1], steps[2], steps[3]], true).map((s) => s.label)).toEqual(['Soundcheck', 'Show', 'End']);
  });

  it('another admin following keeps the four times too', () => {
    expect(stageStepsFor(steps, false)).toHaveLength(4);
  });
});

describe('Live header once the set is under way, audit 12-15 W-13', () => {
  it('before the show: title, venue and the times', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 20, 0));
    stage(live({ isLeader: false }));
    // 2.0: in the one line over the title.
    expect(document.body.textContent).toMatch(/Live · Fri 27 Nov · The Loft/);
    expect(screen.queryByRole('list', { name: 'Run of show' })?.closest('.hidden')).toBeNull();
    vi.useRealTimers();
  });

  it('after the show time: one line with the show time, no venue, no times; the setlist gets the room', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 21, 30));
    stage(live({ isLeader: false }));
    expect(document.body.textContent).toMatch(/Live · Fri 27 Nov · Show 9(:00)?\s?PM/);
    expect(document.body.textContent).not.toContain('The Loft');
    expect(screen.getByRole('list', { name: 'Run of show' }).closest('.hidden')).not.toBeNull();
    vi.useRealTimers();
  });

  it('the band past the first song: the same, even before the show time', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 20, 0));
    stage(live({ isLeader: true, index: 1 }));
    expect(document.body.textContent).not.toContain('The Loft');
    vi.useRealTimers();
  });
});
