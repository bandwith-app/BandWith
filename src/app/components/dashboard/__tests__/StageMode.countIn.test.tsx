import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles, StageCountInOverlay } from '../StageCountIn';
import { COUNTIN_LEAD_MS, countInPlan, startCountIn, type CountInState } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { setCountInStyle } from '@/lib/services/countInStyle';
import { setCountInPrefs } from '@/lib/countInPrefs';
import { haptic } from '@/lib/haptics';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetCountInStyles();
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', bpm: 120, lyrics: 'Down by the Hudson\nLights on the water', timeSignature: '6/8', countInBars: 2, pickupBeats: 1 },
  { id: 'r2', songId: 's2', title: 'Crazy in Love', bpm: 99, backingTrack: true, lyrics: 'Uh oh' },
  { id: 'r3', songId: 's3', title: 'No Tempo', lyrics: 'La la' },
];

function live(over: Partial<StageLiveControls> = {}, state: CountInState | null = null) {
  const countIn = { state, mine: !!state && state.from === 'me', offset: 0, set: vi.fn() };
  const playhead = { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' };
  const controls: StageLiveControls = {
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
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn,
    playhead,
    ...over,
  };
  return { controls, countIn, playhead };
}

const stage = (l: StageLiveControls, extra: Partial<React.ComponentProps<typeof StageMode>> = {}) =>
  render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={l} onClose={() => {}} {...extra} />);

describe('Stage mode count-in (plan §6)', () => {
  it('the leader counts the band in: 6/8, two bars, a pickup; Follow the tempo starts at bar 1', () => {
    const { controls, countIn, playhead } = live();
    stage(controls);
    const before = performance.timeOrigin + performance.now();
    fireEvent.click(screen.getByRole('button', { name: 'Count in the band' }));
    const after = performance.timeOrigin + performance.now();
    const sent = countIn.set.mock.calls[0][0] as CountInState;
    expect(sent).toMatchObject({ on: true, songId: 'r1', bpm: 120, time: '6/8', bars: 2, pickup: 1, style: 'down' });
    // 1.5 s after the tap.
    expect(sent.startAt).toBeGreaterThanOrEqual(before + COUNTIN_LEAD_MS - 1);
    expect(sent.startAt).toBeLessThanOrEqual(after + COUNTIN_LEAD_MS + 1);
    const head = playhead.set.mock.calls[0][0];
    expect(head).toMatchObject({ on: true, songId: 'r1', bpm: 120 });
    expect(head.startAt).toBe(sent.startAt + countInPlan(sent).endAt);
  });

  it('no Count in on a backing-track song or while the stage manager plays; the sheet forces one', () => {
    const { controls, countIn } = live({ index: 1 });
    stage(controls);
    expect(screen.queryByRole('button', { name: 'Count in the band' })).toBeNull();
    const regiaPlaying = { on: false, status: 'idle', nowPlaying: { state: { playing: true, songId: 'r1' } } } as unknown as StageRegia;
    cleanup();
    const other = live({ index: 0 });
    stage(other.controls, { regia: regiaPlaying });
    expect(screen.queryByRole('button', { name: 'Count in the band' })).toBeNull();
    cleanup();
    // Forced from Live's Options (2.0: one tap less than the count-in sheet, where it was).
    stage(controls);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByText('This song is played with a backing track: the track starts the band.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Count in anyway' }));
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r2', bpm: 99 }));
  });

  it('marks its dialog data-bw-stage: the floor wedge over it tells it from a sheet on top', () => {
    stage(live().controls);
    expect(screen.getByRole('dialog', { name: 'Live: Gig' }).hasAttribute('data-bw-stage')).toBe(true);
  });

  it('no Count in without a BPM, nor for a member', () => {
    stage(live({ index: 2 }).controls);
    expect(screen.queryByRole('button', { name: 'Count in the band' })).toBeNull();
    cleanup();
    stage(live({ isLeader: false }).controls);
    expect(screen.queryByRole('button', { name: 'Count in the band' })).toBeNull();
  });

  it('the leader sets the band’s direction in the sheet', () => {
    stage(live().controls);
    // Found by its name, not a second stopwatch next to Count in.
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('button', { name: 'Count-in options' })).toHaveTextContent('Count-in');
    fireEvent.click(screen.getByRole('button', { name: 'Count-in options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Count up: 1 2 3 4' }));
    expect(setCountInStyle).toHaveBeenCalledWith('band-1', 'up');
    expect(screen.getByRole('button', { name: 'Count up: 1 2 3 4' }).getAttribute('aria-pressed')).toBe('true');
    // This phone: vibration on; the speaker only once a sound is chosen.
    const vibrate = screen.getByRole('switch', { name: /Vibrate on every beat/ });
    fireEvent.click(vibrate);
    expect(vibrate.getAttribute('aria-checked')).toBe('true');
    expect((screen.getByRole('switch', { name: /phone’s speaker/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Click' }));
    expect((screen.getByRole('switch', { name: /phone’s speaker/ }) as HTMLButtonElement).disabled).toBe(false);
    // In a browser (no output route known) the hint says what to do there, in plain words.
    expect(screen.getByText('In a browser, turn this on to hear the count, also in headphones.')).toBeInTheDocument();
    localStorage.clear();
  });

  it('a member whose clock runs ahead still gets the count once the first clock reply corrects the offset', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const mine = performance.timeOrigin + performance.now();
    // The leader's clock is 5 s behind this phone's: with no clock reply yet
    // (offset 0) a 120 BPM count looks long over.
    const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: mine - 5000 });
    const props = { state, title: 'Harbor Lights', accent: '#d4ff3a', canStop: false, onStop: () => {} };
    const { rerender } = render(<StageCountInOverlay {...props} offset={0} />);
    act(() => void vi.advanceTimersByTime(50));
    expect(screen.queryByRole('dialog', { name: /Count-in/ })).toBeNull();
    // The reply: their clock minus mine.
    rerender(<StageCountInOverlay {...props} offset={-5000} />);
    act(() => void vi.advanceTimersByTime(50));
    expect(screen.getByRole('dialog', { name: 'Count-in · Harbor Lights' })).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS));
    expect(screen.getByTestId('countin-number').textContent).toBe('4');
  });

  it('a direction that can’t be saved (no signal) goes back and says so', async () => {
    vi.mocked(setCountInStyle).mockResolvedValueOnce({ error: new Error('Load failed') });
    stage(live().controls);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Count-in options' }));
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Count up: 1 2 3 4' })));
    expect(screen.getByRole('button', { name: 'Count down: 4 3 2 1' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved: the band still counts the old way. Check your connection and try again.');
    // The next try clears it.
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Count up: 1 2 3 4' })));
    expect(screen.getByRole('button', { name: 'Count up: 1 2 3 4' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('each number carries the moment of its beat on this phone (the leader’s clock, through the offset)', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const now = performance.timeOrigin + performance.now();
    const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now });
    const member = live({ isLeader: false }, state);
    // The leader's clock runs 40 ms ahead of this phone's.
    member.controls.countIn!.offset = 40;
    stage(member.controls);
    const beat = (i: number) => String(Math.round(state.startAt + countInPlan(state).events[i].at - 40));
    act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
    const num = screen.getByTestId('countin-number');
    expect(num.textContent).toBe('4');
    expect(num.dataset.at).toBe(beat(0));
    act(() => void vi.advanceTimersByTime(500));
    expect(num.textContent).toBe('3');
    expect(num.dataset.at).toBe(beat(1));
    act(() => void vi.advanceTimersByTime(1500));
    expect(num.textContent).toBe('GO');
    expect(num.dataset.at).toBe(beat(4));
  });

  it('live v2: the last beat shows the first chord, big, so everyone knows what to play on 1', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const now = performance.timeOrigin + performance.now();
    const chart = { v: 1 as const, source: 'ireal' as const, title: 'Bb Song', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['Bb7'] }, { chords: ['F'] }] }] };
    const list: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Bb Song', bpm: 120, chart }];
    const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now });
    const member = live({ isLeader: false, v2: true }, state);
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={list} bandId="band-1" live={member.controls} onClose={() => {}} />);
    const first = () => document.querySelector('[data-countin-first]') as HTMLElement;
    act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
    expect(screen.getByTestId('countin-number').textContent).toBe('4');
    expect(first().hidden).toBe(true);
    // 4 3 2 … 1: the last beat.
    act(() => void vi.advanceTimersByTime(1500));
    expect(screen.getByTestId('countin-number').textContent).toBe('1');
    expect(first().hidden).toBe(false);
    expect(first()).toHaveTextContent('First chord');
    expect(first()).toHaveTextContent('B♭7');
    // GO: the song shows it now.
    act(() => void vi.advanceTimersByTime(500));
    expect(first().hidden).toBe(true);
  });

  // CI 11-23 (live-tempo e2e, Duo profiles): the number was written only by
  // the animation frame, so a screen drawing about one frame a second skipped
  // a count ("3 2 GO") and buzzed late.
  it('a phone that draws a frame only now and then still shows, and buzzes, every count on its beat', () => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    // A frame every 2 s: four beats at 120 BPM go by between two of them.
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => window.setTimeout(() => cb(performance.now()), 2000));
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => window.clearTimeout(id));
    setCountInPrefs({ vibrate: true });
    vi.mocked(haptic.tap).mockClear();
    vi.mocked(haptic.medium).mockClear();
    try {
      const now = performance.timeOrigin + performance.now();
      const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now });
      render(<StageCountInOverlay state={state} offset={0} title="Harbor Lights" accent="#d4ff3a" canStop={false} onStop={() => {}} />);
      const num = screen.getByTestId('countin-number');
      const beat = (i: number) => String(Math.round(state.startAt + countInPlan(state).events[i].at));
      act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
      const shown: string[] = [];
      for (let i = 0; i < 5; i++) {
        shown.push(num.textContent ?? '');
        expect(num.dataset.at).toBe(beat(i));
        act(() => void vi.advanceTimersByTime(500));
      }
      expect(shown).toEqual(['4', '3', '2', '1', 'GO']);
      // One buzz a count, never two (the frame that comes later finds it up): the bar's first and GO harder.
      expect(haptic.medium).toHaveBeenCalledTimes(2);
      expect(haptic.tap).toHaveBeenCalledTimes(3);
    } finally {
      setCountInPrefs({ vibrate: false });
      frame.mockRestore();
      cancel.mockRestore();
    }
  });

  it('every phone shows the count as a strip on top, on the shared clock; a member can hide it, the leader stops it', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const now = performance.timeOrigin + performance.now();
    const state = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now });
    const member = live({ isLeader: false }, state);
    stage(member.controls);
    const dialog = screen.getByRole('dialog', { name: 'Count-in · Harbor Lights' });
    // A strip on the top edge, not a black screen over the song (owner 12-22, as Practice's).
    expect(dialog.className).not.toContain('inset-0');
    expect(dialog.className).toContain('top-0');
    // Not modal: the song and the transport under it stay in use.
    expect(dialog.getAttribute('aria-modal')).toBe('false');
    // Over every Live screen (Song only 130), under the urgent alerts (182–183).
    const z = Number(/z-\[(\d+)\]/.exec(dialog.className)?.[1]);
    expect(z).toBeGreaterThan(165);
    expect(z).toBeLessThan(182);
    act(() => void vi.advanceTimersByTime(COUNTIN_LEAD_MS + 20));
    expect(screen.getByTestId('countin-number').textContent).toBe('4');
    // Each beat pulses the strip, then fades; the song under it stays still.
    expect(dialog).toContainElement(screen.getByTestId('countin-flash'));
    const flash = () => Number(screen.getByTestId('countin-flash').style.opacity);
    expect(flash()).toBeGreaterThan(0.12);
    act(() => void vi.advanceTimersByTime(400));
    expect(flash()).toBeLessThan(0.03);
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByTestId('countin-number').textContent).toBe('2');
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByTestId('countin-number').textContent).toBe('GO');
    expect(dialog.getAttribute('data-stage')).toBe('go');
    // The band is playing: the strip lets every touch through and only fades.
    expect(dialog.className).toContain('pointer-events-none');
    expect(screen.queryByRole('button', { name: 'Hide on this device' })).toBeNull();
    act(() => void vi.advanceTimersByTime(800));
    expect(screen.queryByRole('dialog', { name: /Count-in/ })).toBeNull();
    cleanup();
    // Hide on this device (member) / Stop for everyone (leader).
    const again = startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: performance.timeOrigin + performance.now() });
    stage(live({ isLeader: false }, again).controls);
    fireEvent.click(screen.getByRole('button', { name: 'Hide on this device' }));
    expect(screen.queryByRole('dialog', { name: /Count-in/ })).toBeNull();
    cleanup();
    const mine = { ...again, from: 'me' };
    const leader = live({}, mine);
    stage(leader.controls);
    // No transport on screen (jsdom draws nothing): the strip has a Stop too.
    expect(screen.getAllByRole('button', { name: 'Stop the count-in' })).toHaveLength(2);
    fireEvent.click(within(screen.getByRole('dialog', { name: /Count-in/ })).getByRole('button', { name: 'Stop the count-in' }));
    const stopped = leader.countIn.set.mock.calls[0][0] as CountInState;
    expect(stopped).toMatchObject({ on: false, songId: 'r1' });
    expect(stopped.seq).toBeGreaterThan(mine.seq);
  });

  it('the leader has one Stop: the strip has its own only while the transport’s is out of sight', async () => {
    const size = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 50, 50));
    const at = document.elementFromPoint;
    let over: Element | null = null;
    document.elementFromPoint = () => over ?? document.querySelector('[data-count-stop]');
    try {
      const mine = startCountIn({ from: 'me', songId: 'r1', bpm: 60, meter: meterOf('4/4'), now: performance.timeOrigin + performance.now() });
      const view = stage(live({}, mine).controls);
      const inStrip = () => within(screen.getByRole('dialog', { name: /Count-in/ })).queryByRole('button', { name: 'Stop the count-in' });
      expect(document.querySelector('[data-count-stop]')).not.toBeNull();
      expect(inStrip()).toBeNull();
      // A sheet over the transport: the strip has it back.
      over = document.body;
      act(() => void document.dispatchEvent(new Event('scroll')));
      await vi.waitFor(() => expect(inStrip()).not.toBeNull());
      view?.unmount?.();
    } finally {
      size.mockRestore();
      document.elementFromPoint = at;
    }
  });

  // Owner 12-22: "it must be a strip in rehearsals and gigs too, not only in Practice".
  describe('the song stays readable from the first count', () => {
    const fake = () => vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
    const counting = (over: Partial<Parameters<typeof startCountIn>[0]> = {}) =>
      startCountIn({ from: 'leader', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: performance.timeOrigin + performance.now(), ...over });
    const lit = () => document.querySelector('[data-count-first], [data-follow-now][data-line]');
    const tab = (name: string) => screen.getByRole('tab', { name });

    for (const kind of ['gig', 'rehearsal'] as const) {
      it(`${kind}: a member on the Setlist tab gets the song, its first line already lit`, () => {
        fake();
        const member = live({ isLeader: false }, counting());
        stage(member.controls, { kind });
        expect(screen.getByRole('dialog', { name: 'Count-in · Harbor Lights' })).toBeInTheDocument();
        expect(screen.getByText('Down by the Hudson')).toBeInTheDocument();
        expect(lit()).toHaveTextContent('Down by the Hudson');
        // Back to the setlist by hand during the count: it stays there.
        fireEvent.click(tab('Setlist'));
        act(() => void vi.advanceTimersByTime(100));
        expect(tab('Setlist').getAttribute('aria-selected')).toBe('true');
      });
    }

    it('the line is no longer marked once the count is over, stopped or hidden', () => {
      fake();
      const member = live({ isLeader: false }, counting());
      stage(member.controls);
      expect(document.querySelector('[data-count-first]')).not.toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Hide on this device' }));
      expect(document.querySelector('[data-count-first]')).toBeNull();
    });

    it('whoever is on their own stays where they are: the setlist, or another song, never lit', () => {
      fake();
      const own = live({ isLeader: false, following: false, followMode: 'own', stayHere: vi.fn() }, counting());
      stage(own.controls);
      expect(tab('Setlist').getAttribute('aria-selected')).toBe('true');
      cleanup();
      const other = live({ isLeader: false, following: false, followMode: 'own', index: 1 }, counting());
      stage(other.controls);
      fireEvent.click(screen.getAllByRole('tab')[1]);
      expect(screen.getByText('Uh oh')).toBeInTheDocument();
      expect(lit()).toBeNull();
      // The strip still says which song the band counts in.
      expect(screen.getByRole('dialog', { name: 'Count-in · Harbor Lights' })).toHaveTextContent('Harbor Lights');
    });

    it('a song with no lyrics or chart: nothing to read, so the count is big; with words it is not', () => {
      fake();
      const list: StageSong[] = [{ id: 'r1', songId: 's1', title: 'Harbor Lights', bpm: 120 }, songs[1]];
      render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={list} bandId="band-1" live={live({ isLeader: false }, counting()).controls} onClose={() => {}} />);
      expect(screen.getByRole('dialog', { name: /Count-in/ }).hasAttribute('data-roomy')).toBe(true);
      cleanup();
      stage(live({ isLeader: false }, counting()).controls);
      expect(screen.getByRole('dialog', { name: /Count-in/ }).hasAttribute('data-roomy')).toBe(false);
      cleanup();
      // A digital score alone is something to read: in Laptop pose the big count pushed it off the display for the whole song.
      const digital = { songId: 's1', path: 'p', fileName: 'a.musicxml', players: {}, parts: [{ id: 'P1', name: 'Trumpet', bars: 8 }], form: null } as unknown as StageSong['digital'];
      render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={[{ ...list[0], digital }, songs[1]]} bandId="band-1" live={live({ isLeader: false }, counting()).controls} onClose={() => {}} />);
      expect(screen.getByRole('dialog', { name: /Count-in/ }).hasAttribute('data-roomy')).toBe(false);
    });
  });
});
