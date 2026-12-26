/**
 * Review of PR 807: in the stage manager's full screen, "Open the words" on a
 * song they were only looking at switched the song the band was playing. The
 * choice acts on the song tapped, never on the one playing.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/score/store', () => ({ scoreText: () => new Promise(() => {}) }));
vi.mock('@/lib/AuthContext', async (orig) => ({ ...(await orig<typeof import('@/lib/AuthContext')>()), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view-digital', 'score');
});
afterEach(cleanup);

const digital = (songId: string) => ({ songId, path: 'p', fileName: 'a.musicxml', players: { me: 'P1' }, parts: [{ id: 'P1', name: 'Trumpet', bars: 8 }], form: { chart: { sections: [] }, measures: [] } });
const songs = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', lyrics: 'Lights on the harbor', digital: digital('s1') },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', lyrics: 'Low tide, slow ride', digital: digital('s2') },
] as unknown as StageSong[];

const controls = {
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(), v2: true,
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
  playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' },
} as unknown as StageLiveControls;
const regia = {
  available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
  readiness: { withAudio: 0, ready: 0, missing: 0, noAudio: 2 }, downloading: null, cached: new Set(), audio: {}, failed: [],
  retry: vi.fn(), nextPlayable: null, checking: false, error: null, dismissError: vi.fn(), play: vi.fn(), toggle: vi.fn(),
  stop: vi.fn(), playing: false, loadedIndex: -1, output: null, outputWarning: null, playExtra: vi.fn(), keepAwake: false,
} as unknown as StageRegia;

// The stage manager's screen lies over Stage mode: only what is on it counts.
const full = () => within(document.querySelector<HTMLElement>('[data-regia-full]')!);
const words = (text: string) => full().queryAllByText(text).length;
const openWords = () => fireEvent.click(full().getByRole('button', { name: 'Open the words' }));
const look = (title: string) => fireEvent.click(full().getAllByRole('button', { name: `Cue ${title}` })[0]);

describe('“Open the words” in the stage manager’s full screen', () => {
  it('acts on the song looked at, not on the one playing', () => {
    render(<StageMode title="Gig" dateLabel="Sat 21 Nov" steps={[]} songs={songs} bandId="b1" live={controls} regia={regia} onClose={vi.fn()} />);
    expect(words('Lights on the harbor')).toBe(0);
    look('Low Tide in Red Hook');
    openWords();
    expect(words('Low tide, slow ride')).toBeGreaterThan(0);
    // Back to the song on air: its score, as it was.
    look('Harbor Lights');
    expect(words('Lights on the harbor')).toBe(0);
    expect(full().getByRole('button', { name: 'Open the words' })).toBeTruthy();
    // Opening the playing song's words leaves the other one open too.
    openWords();
    look('Low Tide in Red Hook');
    expect(words('Low tide, slow ride')).toBeGreaterThan(0);
    expect(controls.select).not.toHaveBeenCalled();
  });
});
