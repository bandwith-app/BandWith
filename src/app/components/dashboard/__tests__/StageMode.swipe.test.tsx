import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { meterOf } from '@/lib/meter';
import { startCountIn } from '@/lib/countIn';
import { clickForSong, nowMs } from '@/lib/stageClick';
import { pausePlayhead, startPlayhead, buildTimeline, type PlayheadState } from '@/lib/playhead';
import type { StageRegia } from '@/app/components/event/useStageRegia';

// Live v2 opens on the song; without v2 the Setlist tabs do.
const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'lyrics');
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', lyrics: 'Down by the Hudson' },
  { id: 'r2', songId: 's2', title: 'Superstition', lyrics: 'Neon on the corner' },
  { id: 'r3', songId: 's3', title: 'Valerie', lyrics: 'Rain on the rooftop' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  v2: true,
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
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  ...over,
});

const stage = (l: StageLiveControls) => {
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
  openSong();
};

const body = () => document.querySelector('[data-stage-song-body]') as HTMLElement;
const swipeLeft = (el: HTMLElement, { from = 300, to = 150, dy = 0 } = {}) => {
  fireEvent.pointerDown(el, { pointerId: 1, pointerType: 'touch', clientX: from, clientY: 400 });
  fireEvent.pointerUp(el, { pointerId: 1, pointerType: 'touch', clientX: to, clientY: 400 + dy });
};

describe('Stage mode, live v2: swipe and pedals (plan L6)', () => {
  it('sideways is the app’s, not the browser’s scroll: Android ended every swipe with a pointercancel', () => {
    stage(live());
    expect(body().style.touchAction).toBe('pan-y pinch-zoom');
  });
  it('a member’s clear swipe on the song steps it (a peek, L1)', () => {
    const l = live();
    stage(l);
    swipeLeft(body());
    expect(l.go).toHaveBeenCalledWith(1);
    // Too steep: scrolling, not a swipe.
    swipeLeft(body(), { dy: 200 });
    expect(l.go).toHaveBeenCalledTimes(1);
    // No Undo for a member: it's their own peek.
    expect(document.querySelector('[data-swipe-undo]')).toBeNull();
  });

  it('what is wider than the screen, a control and the screen’s edge keep the finger', () => {
    const l = live();
    stage(l);
    const inside = (html: string) => {
      const d = document.createElement('div');
      d.innerHTML = html;
      body().appendChild(d);
      return d.querySelector<HTMLElement>('i, button')!;
    };
    const wide = inside('<div style="overflow-x: auto"><i>Bar</i></div>');
    Object.defineProperties(wide.parentElement!, { scrollWidth: { value: 900 }, clientWidth: { value: 340 } });
    swipeLeft(wide);
    // At its end too: nobody can tell an end from a middle with the band playing.
    wide.parentElement!.scrollLeft = 560;
    swipeLeft(wide);
    swipeLeft(inside('<button type="button">Who sings what</button>'));
    swipeLeft(body(), { from: 10, to: 200 });
    swipeLeft(body(), { from: window.innerWidth - 10, to: 200 });
    expect(l.go).not.toHaveBeenCalled();
    swipeLeft(inside('<button type="button" data-chord="Am"><i>Am</i></button>'));
    expect(l.go).toHaveBeenCalledTimes(1);
  });

  it('the leader’s swipe moves the band, with an Undo back to the song before', () => {
    const l = live({ isLeader: true, canReorder: true });
    stage(l);
    swipeLeft(body());
    expect(l.go).toHaveBeenCalledWith(1);
    // The band moved (the controls now say song 2).
    cleanup();
    const go = vi.fn();
    const moved = live({ isLeader: true, canReorder: true, go });
    const view = render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={moved} onClose={vi.fn()} />);
    openSong();
    swipeLeft(body());
    view.rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={{ ...moved, index: 1 }} onClose={vi.fn()} />);
    const undo = screen.getByRole('button', { name: /^Moved the band to .+ · Undo$/ });
    fireEvent.click(undo);
    expect(moved.select).toHaveBeenCalledWith(0);
    expect(screen.queryByRole('button', { name: /^Moved the band to/ })).toBeNull();
  });

  it('a swipe skips struck songs, like Next', () => {
    const l = live({ isLeader: true, canReorder: true, skipped: new Set(['r2']) });
    const view = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
    openSong();
    swipeLeft(body());
    view.rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={{ ...l, index: 2 }} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Moved the band to .+ · Undo$/ })).toBeTruthy();
  });

  it('pedals step the song in every view, also the setlist; not while typing', () => {
    const l = live();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(l.go).toHaveBeenCalledWith(1);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(l.go).toHaveBeenCalledTimes(1); // index 0: nothing before
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(l.go).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it('off (live_v2 false): no swipe, no pedals here', () => {
    const l = live({ v2: false });
    stage(l);
    swipeLeft(body());
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(l.go).not.toHaveBeenCalled();
  });
});

describe('a swipe by whoever leads, while the song plays (owner, 12-26)', () => {
  const one = (c: string) => ({ chords: [c] });
  const chart = { v: 1 as const, source: 'ireal' as const, title: 'Harbor Lights', time: '4/4', sections: [{ label: 'Verse', bars: ['C', 'F', 'G', 'C'].map(one) }] };
  // Four bars of 2 s: over after 8 s.
  const played: StageSong[] = [{ ...songs[0], key: 'C', bpm: 120, lyrics: '# Verse\n[C]Down by the Hudson', chart }, ...songs.slice(1)];
  const head = (ms: number, from = 'me') => startPlayhead({ from, songId: 'r1', bpm: 120, startAt: nowMs() - ms });
  const at = (state: PlayheadState | null, mine = true): Partial<StageLiveControls> => ({ playhead: { state, mine, offset: 0, set: vi.fn(), clientId: 'me' } });
  const leads = (over: Partial<StageLiveControls> = {}) => live({ isLeader: true, canReorder: true, ...over });
  const el = (l: StageLiveControls, regia?: StageRegia) => <StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" kind="rehearsal" steps={[]} songs={played} bandId="b1" live={l} regia={regia} onClose={vi.fn()} />;
  const show = (l: StageLiveControls, regia?: StageRegia) => {
    const view = render(el(l, regia));
    openSong();
    return view;
  };
  const track = (songId: string) => ({ available: true, on: false, nowPlaying: { offset: 0, state: { playing: true, songId, positionMs: 4_000, durationMs: 200_000, at: nowMs() } } }) as unknown as StageRegia;
  const count = () => startCountIn({ from: 'me', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: nowMs() });
  const click = { state: { on: true, songId: 'r1', from: 'me', seq: 1, startAt: nowMs(), bars: null, ...clickForSong(120, meterOf('4/4')) }, mine: true, offset: 0, setOn: vi.fn() } as unknown as StageLiveControls['click'];

  it('a pedal rests from Get ready to the first bar, then steps the band as it did', () => {
    const l = leads({ countIn: { state: count(), mine: true, offset: 0, set: vi.fn() } });
    const view = show(l);
    for (const key of ['PageDown', 'ArrowRight']) fireEvent.keyDown(document.body, { key });
    expect(l.go).not.toHaveBeenCalled();
    view.unmount();
    const after = leads({});
    show(after);
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect(after.go).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => [Partial<StageLiveControls>, StageRegia?]]>([
    ['the count-in', () => [{ countIn: { state: count(), mine: true, offset: 0, set: vi.fn() } }]],
    ['the click alone', () => [{ click }]],
    ['the track, from another device', () => [{}, track('r1')]],
    ['the song from its place', () => [at(head(3_000))]],
    ['the song someone else started, then this phone took the lead', () => [at(head(3_000, 'other-phone'), false)]],
  ])('%s: no swipe changes song, Next still does', (_what, given) => {
    const [over, regia] = given();
    const l = leads(over);
    show(l, regia);
    swipeLeft(body());
    expect(l.go).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: /^Next/ })[0]);
    expect(l.go).toHaveBeenCalledTimes(1);
  });

  it('paused, over, stopped, or the track of another song: a swipe changes song again', () => {
    const line = buildTimeline({ bpm: 120, lyrics: played[0].lyrics, chart })!;
    const cases: [string, Partial<StageLiveControls>, StageRegia?][] = [
      ['paused', at(pausePlayhead(head(3_000), nowMs(), line))],
      ['paused with the click on', { ...at(pausePlayhead(head(3_000), nowMs(), line)), click }],
      ['over', at(head(60_000))],
      ['stopped', at({ ...head(3_000), on: false })],
      ['another song’s track', {}, track('r2')],
    ];
    for (const [what, over, regia] of cases) {
      const l = leads(over);
      show(l, regia);
      swipeLeft(body());
      expect([what, vi.mocked(l.go).mock.calls.length]).toEqual([what, 1]);
      cleanup();
    }
  });

  it('the lead changes hands mid-song: who leads now can’t, who led peeks', () => {
    const l = live({ ...at(head(3_000, 'other-phone'), false), followMode: 'following' });
    const view = show(l);
    swipeLeft(body());
    expect(l.go).toHaveBeenCalledTimes(1);
    const now = { ...l, go: vi.fn(), isLeader: true, canReorder: true, followMode: undefined };
    view.rerender(el(now));
    swipeLeft(body());
    expect(now.go).not.toHaveBeenCalled();
    const after = { ...l, go: vi.fn() };
    view.rerender(el(after));
    swipeLeft(body());
    expect(after.go).toHaveBeenCalledTimes(1);
  });

  it('a member’s swipe is a peek, whatever plays', () => {
    const l = live({ ...at(head(3_000, 'other-phone'), false), followMode: 'following', click: { ...click!, mine: false } });
    show(l, track('r1'));
    swipeLeft(body());
    expect(l.go).toHaveBeenCalledWith(1);
  });
});
