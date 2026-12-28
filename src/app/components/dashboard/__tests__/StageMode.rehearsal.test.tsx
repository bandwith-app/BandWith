import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { liveLine } from '@/lib/liveLine';
import { followLabel, stageBleNotice } from '@/lib/stageBleNotice';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Paper Boats', key: 'C', bpm: 96, lyrics: '[C]Paper boats on the [G]river' },
  { id: 'r2', songId: 's2', title: 'Superstition', key: 'Ebm', bpm: 100 },
];

/** The admin's live controls (leader, can reorder and strike). */
const leader = (): StageLiveControls => ({
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: true,
  canReorder: true,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  canStrike: true,
  toggleSkip: vi.fn(),
});

const STEPS = [
  { label: 'Load-in', time: '17:00', display: 'TBD' },
  { label: 'Soundcheck', time: '18:30', display: 'TBD' },
  { label: 'Show', time: '21:00', display: 'TBD' },
  { label: 'End', time: '23:30', display: 'TBD' },
];

describe('Stage mode on a rehearsal (live mode)', () => {
  it('is called the rehearsal, not Live, has no run of show and nothing to strike off for tonight', () => {
    render(
      <StageMode kind="rehearsal" title="Weekly rehearsal" dateLabel="Tue 17 Nov" date="2026-11-17" steps={[]} songs={songs} live={leader()} onClose={vi.fn()} />,
    );
    expect(screen.getByRole('dialog', { name: 'Rehearsal: Weekly rehearsal' })).toBeInTheDocument();
    expect(screen.getByText('Rehearsal · Tue 17 Nov')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Run of show' })).toBeNull();
    expect(screen.queryByText('Load-in')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Skip a song' })).toBeNull();
    // The live core stays: the songs, Prev / Next, the leader's status.
    expect(screen.getByText('Paper Boats')).toBeInTheDocument();
    expect(screen.getByText('Superstition')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next song' })).toBeEnabled();
    expect(screen.getAllByRole('button', { name: 'Exit rehearsal' }).length).toBeGreaterThan(0);
    // Nowhere on the screen is a rehearsal called Live: that word is the gig's.
    expect(document.body.textContent).not.toMatch(/\bLive\b/);
    for (const el of Array.from(document.querySelectorAll('[aria-label]'))) expect(el.getAttribute('aria-label')).not.toMatch(/\bLive\b/);
  });

  it('says when no focus songs were picked', () => {
    render(<StageMode kind="rehearsal" title="New songs rehearsal" dateLabel="Tue 24 Nov" steps={[]} songs={[]} onClose={vi.fn()} />);
    expect(screen.getByText('No songs picked for this rehearsal yet.')).toBeInTheDocument();
    expect(screen.queryByText('No setlist attached to this gig.')).toBeNull();
  });
});

describe('Stage mode on a gig (unchanged)', () => {
  it('keeps its name, the run of show and striking songs off for tonight', () => {
    // The afternoon of the gig: the show is still ahead (after it the header shrinks, W-13).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 16, 14, 0));
    render(
      <StageMode title="Rooftop Session" dateLabel="Mon 16 Nov" date="2026-11-16" steps={STEPS} songs={songs} live={leader()} onClose={vi.fn()} />,
    );
    expect(screen.getByRole('dialog', { name: 'Live: Rooftop Session' })).toBeInTheDocument();
    expect(screen.getByText('Live · Mon 16 Nov')).toBeInTheDocument();
    const run = screen.getByRole('list', { name: 'Run of show' });
    for (const label of ['Load-in', 'Soundcheck', 'End']) expect(run).toHaveTextContent(label);
    // 2.0: no minus on every row; one button asks which song.
    fireEvent.click(screen.getByRole('button', { name: 'Skip a song' }));
    expect(screen.getByRole('button', { name: 'Skip Paper Boats tonight' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Exit Live' }).length).toBeGreaterThan(0);
    vi.useRealTimers();
  });

  it('with no setlist says so for the gig', () => {
    render(<StageMode title="Rooftop Session" dateLabel="Mon 16 Nov" steps={STEPS} songs={[]} onClose={vi.fn()} />);
    expect(screen.getByText('No setlist attached to this gig.')).toBeInTheDocument();
  });
});

describe('the words around a rehearsal', () => {
  it('the line under the button, the band’s link and who left', () => {
    expect(liveLine({ leads: false, online: true, bluetooth: false, rehearsal: true })).toBe('In the rehearsal you follow the leader');
    expect(followLabel({ following: true, leaderSeen: true, leaderHere: false, connected: true, rehearsal: true })).toBe('Leader left the rehearsal');
    expect(followLabel({ following: true, leaderSeen: true, leaderHere: false, connected: true, leaderName: 'Marta', rehearsal: true })).toBe('Marta left the rehearsal');
    const base = { isLeader: false, followers: 0, unsigned: false, platform: 'ios' as const, online: false, rehearsal: true };
    expect(stageBleNotice({ ...base, status: 'searching' })?.text).toBe('Not connected: ask the leader to open the rehearsal');
    expect(stageBleNotice({ ...base, status: 'leading', isLeader: true })?.text).toBe('No phones connected yet: ask the band to open the rehearsal');
  });
});
