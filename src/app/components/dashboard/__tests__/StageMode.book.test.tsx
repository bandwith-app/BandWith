/** The Duo as a book: Live gets its width a moment after it opens, and the song is on one page, never across the fold. */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { computePosture, SETTLE_MS, updatePosture } from '@/lib/posture';

const watched: { el: Element; tell: ResizeObserverCallback }[] = [];
globalThis.ResizeObserver = class {
  constructor(private tell: ResizeObserverCallback) {}
  observe(el: Element) {
    watched.push({ el, tell: this.tell });
  }
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const live = {
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(), v2: true,
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
  playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' },
} as unknown as StageLiveControls;
const root = document.documentElement;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  root.removeAttribute('data-bw-two-pane');
  root.style.removeProperty('--bw-pane-leading-w');
  root.style.removeProperty('--bw-pane-trailing-x');
  act(() => void updatePosture(computePosture({ viewport: { w: 393, h: 852 } })));
});

it('the song goes to its page as soon as Live has its width', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  act(() => void updatePosture(computePosture({ viewport: { w: 951, h: 669 }, division: { x: 455, y: 0, w: 40, h: 669 }, hinge: 'half-open' })));
  act(() => void vi.advanceTimersByTime(SETTLE_MS));
  vi.useRealTimers();
  root.setAttribute('data-bw-two-pane', '');
  root.style.setProperty('--bw-pane-leading-w', '455px');
  root.style.setProperty('--bw-pane-trailing-x', '495px');
  let width = 456;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 0, top: 0, right: width, bottom: 669, x: 0, y: 0, width, height: 669, toJSON: () => ({}) }));
  const songs = [{ id: 'r1', songId: 's1', title: 'Ferry Lights', bpm: 88, lyrics: 'Lights on the ferry' }] as unknown as StageSong[];
  render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="b1" live={live} onClose={vi.fn()} />);
  const stage = () => document.querySelector<HTMLElement>('[data-bw-stage]')!;
  expect(stage().dataset.liveLayout).toBe('strip');
  const say = () => {
    for (const { el, tell } of [...watched]) if (el.isConnected) tell([{ target: el, contentRect: { width, height: 669 } }] as unknown as ResizeObserverEntry[], {} as ResizeObserver);
  };
  say();
  width = 879;
  // Told in the frame after the change (watchSize.ts).
  await act(async () => {
    say();
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
  expect(stage().dataset.liveLayout).toBe('rail');
  const column = [...stage().querySelectorAll<HTMLElement>('[style]')].find((e) => e.style.gridTemplateColumns)!;
  expect(column.style.gridTemplateColumns).toMatch(/^439px /);
});
