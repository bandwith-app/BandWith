import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));
const music = vi.hoisted(() => ({ stop: vi.fn() }));
vi.mock('@/lib/musicPlace', async (orig) => ({ ...(await orig<object>()), stopMusicForGood: music.stop }));

const lockNow = vi.hoisted(() => ({ on: false, waiting: null as (() => unknown) | null }));
vi.mock('@/lib/liveLock', async (orig) => ({
  ...(await orig<object>()),
  lockGate: (proceed?: () => unknown) => (lockNow.on && (lockNow.waiting = proceed ?? null), lockNow.on),
}));
import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn } from '../StageCountIn';
import { COUNTIN_LEAD_MS, startCountIn, type CountInState } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import { startPlayhead } from '@/lib/playhead';
import { getCountsIn, setCountsIn } from '@/lib/services/countsIn';

// The count in the bar, and "Someone in the band" (walk of 12-28).

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(getCountsIn).mockResolvedValue('app');
  __resetCountsIn();
  localStorage.clear();
});

const wall = () => performance.timeOrigin + performance.now();
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', bpm: 120, lyrics: 'Down by the Hudson\nLights on the water', timeSignature: '4/4' },
  { id: 'r2', songId: 's2', title: 'Crazy in Love', bpm: 99, backingTrack: true, countInBars: 0, lyrics: 'Uh oh' },
];
function live(over: Partial<StageLiveControls> = {}, state: CountInState | null = null) {
  const countIn = { state, mine: !!state && state.from === 'me', offset: 0, set: vi.fn() };
  const playhead = { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' };
  const controls: StageLiveControls = {
    index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true, isLeader: true,
    canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn, playhead, v2: true, ...over,
  };
  return { controls, playhead };
}
const page = (l: StageLiveControls) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={l} onClose={() => {}} />;
const byBand = () => localStorage.setItem('bw.countin.by', JSON.stringify({ 'band-1': 'band' }));
const PLAY = 'Play: the song starts at once';
const openCountIn = () => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Count-in' }));
};

describe('somebody in the band counts', () => {
  it('bar 1 is when the finger touched Play, not when it was lifted', async () => {
    byBand();
    vi.mocked(getCountsIn).mockResolvedValue('band');
    const { controls, playhead } = live();
    render(page(controls));
    const play = screen.getAllByRole('button', { name: PLAY })[0];
    const down = wall();
    fireEvent.pointerDown(play);
    await new Promise((r) => setTimeout(r, 120));
    fireEvent.pointerUp(play);
    fireEvent.click(play);
    expect(Math.abs(playhead.set.mock.calls[0][0].startAt - down)).toBeLessThan(40);
  });

  it('Play says so before it is pressed; not on a song with the count in its track', () => {
    byBand();
    vi.mocked(getCountsIn).mockResolvedValue('band');
    render(page(live().controls));
    // On a line of its own over the bar, never squeezed into the button (walk 8, C3).
    expect(screen.getByText('Press on the one').closest('button')).toBeNull();
    cleanup();
    render(page(live({ index: 1 }).controls));
    expect(screen.queryByText('Press on the one')).toBeNull();
  });

  it('a song playing beside Live stops as this one starts, with no count to stop it', () => {
    byBand();
    const { controls, playhead } = live({ isLeader: false });
    const { rerender } = render(page(controls));
    music.stop.mockClear();
    const state = startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: wall() });
    rerender(page({ ...controls, playhead: { ...playhead, state } }));
    expect(music.stop).toHaveBeenCalled();
  });

  it('changed by another admin: the phone that leads knows the next time Live opens', async () => {
    const { unmount } = render(page(live().controls));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: PLAY })).toBeNull();
    unmount();
    vi.mocked(getCountsIn).mockResolvedValue('band');
    render(page(live().controls));
    await waitFor(() => expect(screen.getAllByRole('button', { name: PLAY }).length).toBeGreaterThan(0));
  });

  it('already in Live: read again when the sheet opens, when the lead changes and when the leader changes it (walk 8, C2)', async () => {
    const said = () => screen.queryAllByRole('button', { name: PLAY }).length > 0;
    for (const change of ['sheet', 'lead', 'leader'] as const) {
      vi.mocked(getCountsIn).mockResolvedValue('app');
      const { controls } = live({ isLeader: change !== 'sheet', leaderId: 'a', countsInSaid: 0 });
      const { rerender } = render(page(controls));
      await act(async () => {});
      vi.mocked(getCountsIn).mockResolvedValue('band');
      vi.mocked(getCountsIn).mockClear();
      if (change === 'sheet') openCountIn();
      else rerender(page({ ...controls, ...(change === 'lead' ? { leaderId: 'b' } : { countsInSaid: 1 }) }));
      await act(async () => {});
      expect(getCountsIn, change).toHaveBeenCalled();
      if (change === 'sheet') expect(within(screen.getByRole('region', { name: 'For the whole band' })).getByText('Someone in the band')).toBeInTheDocument();
      else expect(said(), change).toBe(true);
      cleanup();
      __resetCountsIn();
      localStorage.clear();
    }
  });

  it('locked in Live, the sheet already open: who counts is not changed until the unlock', async () => {
    render(page(live().controls));
    await act(async () => {});
    openCountIn();
    lockNow.on = true;
    fireEvent.click(within(screen.getByRole('region', { name: 'For the whole band' })).getByText('Someone in the band'));
    await act(async () => {});
    expect(setCountsIn).not.toHaveBeenCalled();
    lockNow.on = false;
    await act(async () => void lockNow.waiting!());
    expect(setCountsIn).toHaveBeenCalledWith('band-1', 'band');
  });

  it('never read in the middle of a count; after it, it is', async () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    const count = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: wall() });
    const { controls } = live({ isLeader: false, countsInSaid: 0 }, count);
    const { rerender } = render(page(controls));
    await act(async () => {});
    vi.mocked(getCountsIn).mockClear();
    rerender(page({ ...controls, countsInSaid: 1 }));
    expect(getCountsIn).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(10_000));
    expect(getCountsIn).toHaveBeenCalled();
  });

  it('a change that is saved is told to the phones in Live', async () => {
    const tell = vi.fn();
    render(page(live({ tellCountsIn: tell }).controls));
    openCountIn();
    fireEvent.click(screen.getByRole('button', { name: 'Someone in the band' }));
    await waitFor(() => expect(tell).toHaveBeenCalledTimes(1));
  });

  it('who leads and isn’t an admin, and whoever follows, read who counts; only an admin who leads has the choice', () => {
    byBand();
    vi.mocked(getCountsIn).mockResolvedValue('band');
    for (const over of [{ canEdit: false }, { isLeader: false }]) {
      render(page(live(over).controls));
      openCountIn();
      const part = within(screen.getByRole('region', { name: 'For the whole band' }));
      expect(part.getByText('Someone in the band')).toBeInTheDocument();
      expect(part.getByText('An admin can change it while leading.')).toBeInTheDocument();
      expect(part.queryAllByRole('button')).toHaveLength(0);
      cleanup();
    }
  });
});

describe('the count, big in the bar', () => {
  const inSight = () => {
    const size = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 50, 50));
    const at = document.elementFromPoint;
    document.elementFromPoint = () => document.querySelector('[data-count-bar]');
    return () => void (size.mockRestore(), (document.elementFromPoint = at));
  };

  it('whoever follows has it whole, in the place of the button’s words, with the first chord; the button stays', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const restore = inSight();
    try {
      const chart = { v: 1 as const, source: 'ireal' as const, title: 'Bb Song', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['Bb7'] }, { chords: ['F'] }] }] };
      const count = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: wall() });
      const { controls } = live({ isLeader: false }, count);
      render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={[{ id: 'r1', songId: 's1', title: 'Bb Song', bpm: 120, chart }]} bandId="band-1" live={controls} onClose={() => {}} />);
      const button = () => screen.getByRole('switch', { name: /Following the leader/ });
      expect(within(button()).getByText('Following').closest('.invisible')).toBeNull();
      act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
      expect(button()).toContainElement(screen.getByTestId('countin-number'));
      expect(screen.getByTestId('countin-number')).toHaveClass('bw-count-number');
      expect(within(button()).getByText('Following').closest('.invisible')).not.toBeNull();
      expect(button()).toHaveTextContent('First chord');
      act(() => void vi.advanceTimersByTime(2000));
      expect(within(button()).getByText('Following').closest('.invisible')).toBeNull();
    } finally {
      restore();
    }
  });
});
