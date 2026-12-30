// A member's beat light is one tap away in Live, beside the transport: the same light as
// Options' "Beat light", there only when the song has a tempo.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
  localStorage.clear();
});
afterEach(cleanup);

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', bpm: 120, lyrics: '# Verse\n[C]Walking down' },
  { id: 'r2', songId: 's2', title: 'Valerie', lyrics: 'Rain on the rooftop' },
];

function controls(over: Partial<StageLiveControls> = {}): StageLiveControls {
  return {
    v2: true, index: 0, select: vi.fn(), go: vi.fn(), following: true, followMode: 'following', setFollowing: vi.fn(), stayHere: vi.fn(),
    leaderSeen: true, connected: true, isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(),
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
    playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'member-phone' },
    ...over,
  };
}
const view = (l: StageLiveControls) => <StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} bandId="band-1" live={l} onClose={vi.fn()} />;
const bar = () => within(document.querySelector('[data-v2-transport]') as HTMLElement);

describe('the member’s beat light button', () => {
  it('stands in the bar between the main button and Next, and starts the same light Options does', () => {
    const l = controls();
    render(view(l));
    const button = bar().getByRole('button', { name: 'Start the beat light · 120 BPM' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    const order = bar().getAllByRole('button').concat().map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(order.indexOf('Start the beat light · 120 BPM')).toBe(order.indexOf('Next song') - 1);
    act(() => {
      fireEvent.click(button);
    });
    expect(l.click!.setOn).toHaveBeenCalledWith(true, expect.objectContaining({ bpm: 120 }));
  });

  it('while it runs on this phone it reads as on, and a tap stops it', () => {
    const click = { state: { on: true, bpm: 120, startAt: 0, seq: 1 } as never, mine: true, offset: 0, setOn: vi.fn() };
    render(view(controls({ click })));
    const button = bar().getByRole('button', { name: 'Stop the beat light · 120 BPM' });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(button);
    expect(click.setOn).toHaveBeenCalledWith(false);
  });

  it('no button on a song with no tempo', () => {
    render(view(controls({ index: 1 })));
    expect(bar().queryByRole('button', { name: /beat light/i })).toBeNull();
  });

  it.each([
    ['who leads', { isLeader: true }],
    ['an admin who may take the lead', { canTakeLead: true }],
  ])('%s keeps the bar as it was', (_who, over) => {
    render(view(controls(over)));
    expect(bar().queryByRole('button', { name: /beat light/i })).toBeNull();
  });

  it('Options still has its Beat light', () => {
    render(view(controls()));
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: 'Beat light' })).toBeTruthy();
  });
});
