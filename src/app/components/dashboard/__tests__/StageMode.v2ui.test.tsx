import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn } from '../StageCountIn';
import { BIG_CHORDS_KEY } from '../StageV2';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
import { reportNetworkStatus } from '@/lib/offline/networkState';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import type { CountInState } from '@/lib/countIn';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  reportNetworkStatus(true);
  __resetCountsIn();
});
const size = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};
const jsdomSize = { w: window.innerWidth, h: window.innerHeight };
afterEach(() => size(jsdomSize.w, jsdomSize.h));
// The playhead's clock (nowMs: performance.now) stands still: a test that puts the song 0.4 beats
// before a change must still be there when it checks, however slow the machine is.
let clockSpy: ReturnType<typeof vi.spyOn> | null = null;
afterEach(() => clockSpy?.mockRestore());
beforeEach(() => {
  const frozen = performance.now();
  clockSpy = vi.spyOn(performance, 'now').mockReturnValue(frozen);
  // A phone unless a test says otherwise (liveLayout() reads the window).
  size(390, 844);
  localStorage.clear();
  onClose.mockClear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'chords');
});

// 4/4 at 120: a bar is 2 s. Verse 4 bars + Chorus 2.
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
    { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] },
  ],
};
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', artist: 'Nora Whitfield', key: 'C', bpm: 120, chart, lyrics: '# Verse\n[C]Walking down\n# Chorus\n[F]Hold on' },
  { id: 'r2', songId: 's2', title: 'Valerie', bpm: 112, lyrics: 'Rain on the rooftop' },
];

const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

function live(over: Partial<StageLiveControls> = {}, head: PlayheadState | null = null) {
  const countIn = { state: null as CountInState | null, mine: false, offset: 0, set: vi.fn() };
  const playhead = { state: head, mine: !!over.isLeader, offset: 0, set: vi.fn(), clientId: over.isLeader ? 'leader-phone' : 'member-phone' };
  const controls: StageLiveControls = {
    v2: true,
    index: 0,
    select: vi.fn(),
    go: vi.fn(),
    following: true,
    followMode: 'following',
    setFollowing: vi.fn(),
    stayHere: vi.fn(),
    leaderSeen: true,
    connected: true,
    isLeader: false,
    canReorder: false,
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

const onClose = vi.fn();
const stage = (l: StageLiveControls) =>
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} bandId="band-1" live={l} onClose={onClose} />);
const transport = () => document.querySelector('[data-v2-transport]') as HTMLElement;

describe('Live v2 UI on a phone (plan part D, direction A)', () => {
  it('opens on the song: one strip on top, the labelled transport at the bottom, no old header', () => {
    stage(live().controls);
    expect(document.querySelector('[data-v2-strip]')).not.toBeNull();
    expect(screen.getByRole('button', { name: '01/02 Canal Street. Next: Valerie. Open the setlist' })).toBeTruthy();
    expect(screen.queryByText('Live · Fri 27 Nov')).toBeNull();
    const bar = within(transport());
    expect(bar.getByRole('button', { name: 'Previous song' })).toHaveTextContent('Prev');
    expect(bar.getByRole('button', { name: 'Next song' })).toHaveTextContent('Next');
  });

  it('member: Following is one switch; a tap stays on this song (on your own)', () => {
    const { controls } = live();
    stage(controls);
    const sw = within(transport()).getByRole('switch', { name: 'Following the leader. Tap to stay on your own' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(sw);
    // (Not `stayHere`, which only answers someone looking around: until Dec 27 this tap did nothing.)
    expect(controls.setFollowing).toHaveBeenCalledWith(false);
  });

  it('member peeking: "Back now · auto in N s" and Stay here on the strip', () => {
    const { controls } = live({ followMode: 'peeking', following: false, peekUntil: Date.now() + 6_000 });
    stage(controls);
    const back = within(transport()).getByRole('button', { name: /^Back to the band now/ });
    expect(back).toHaveTextContent(/Auto in [56] s/);
    fireEvent.click(back);
    expect(controls.setFollowing).toHaveBeenCalledWith(true);
    fireEvent.click(within(document.querySelector('[data-v2-strip]') as HTMLElement).getByRole('button', { name: 'Stay here' }));
    expect(controls.stayHere).toHaveBeenCalled();
  });

  it('member on their own: a lime Follow brings them back', () => {
    const { controls } = live({ followMode: 'own', following: false });
    stage(controls);
    expect(screen.getByText('On your own')).toBeTruthy();
    fireEvent.click(within(transport()).getByRole('switch', { name: 'Follow the leader again' }));
    expect(controls.setFollowing).toHaveBeenCalledWith(true);
  });

  it('leader: Play counts the band in and starts the song; while it plays the button is Stop', () => {
    const { controls, countIn, playhead } = live({ isLeader: true, canReorder: true });
    stage(controls);
    const play = within(transport()).getByRole('button', { name: 'Play: count in the band, then the song starts' });
    // One line; how it starts is said with the key.
    expect(play).toHaveTextContent(/^Play$/);
    expect(document.querySelector('[data-v2-strip]')).toHaveTextContent('Count-in · 120 BPM');
    const stop = () => within(transport()).getByRole('button', { name: 'Stop · Hold to stop' });
    expect(stop()).toBeDisabled();
    fireEvent.click(play);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1', bpm: 120 }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
    cleanup();
    const running = live({ isLeader: true, canReorder: true }, { ...playing(2_500), from: 'leader-phone' });
    stage(running.controls);
    // Stop has its own place, and a finger's tap is harmless: held, or a screen reader's click.
    expect(transport().querySelector('[data-state]')).toHaveAttribute('data-state', 'going');
    expect(transport().querySelector('[data-state]')).toHaveTextContent('Playing');
    fireEvent.click(stop(), { detail: 1 });
    expect(running.playhead.set).not.toHaveBeenCalled();
    fireEvent.click(stop(), { detail: 0 });
    expect(running.playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: false }));
    // A tap is answered: how Stop works, in the button itself.
    fireEvent.pointerDown(stop());
    fireEvent.pointerUp(stop());
    // ("Stop" stays under it, unseen: it keeps the button's width.)
    expect(stop().querySelector('[data-told]')).toHaveTextContent(/^Hold to stop$/);
    expect(stop().querySelector('.invisible')).toHaveTextContent(/^Stop$/);
  });

  it('leader: Options has a Stop to tap, only while the song plays; a member has none', () => {
    const options = (l: StageLiveControls) => {
      stage(l);
      fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
      return within(screen.getByRole('dialog', { name: 'Options' }));
    };
    expect(options(live({ isLeader: true }).controls).queryByRole('button', { name: 'Stop the song for everyone' })).toBeNull();
    cleanup();
    expect(options(live({}, playing(2_500)).controls).queryByRole('button', { name: 'Stop the song for everyone' })).toBeNull();
    cleanup();
    const running = live({ isLeader: true }, { ...playing(2_500), from: 'leader-phone' });
    fireEvent.click(options(running.controls).getByRole('button', { name: 'Stop the song for everyone' }), { detail: 1 });
    expect(running.playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: false }));
  });

  it('the section bar lights the section being played', () => {
    stage(live({}, playing(9_000)).controls);
    const bar = document.querySelector('[data-section-bar]') as HTMLElement;
    expect(bar.getAttribute('aria-label')).toBe('Section 2 of 2: Chorus');
    expect(bar.querySelectorAll('[data-now]')).toHaveLength(1);
  });

  it('Options holds the rest: views with Big chords, text size, transpose, Exit live', () => {
    stage(live({}, playing(1_000)).controls);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Options' }));
    const views = sheet.getByRole('radiogroup', { name: 'Song view' });
    expect(within(views).getAllByRole('radio').map((r) => r.textContent)).toContain('Big chords');
    fireEvent.click(within(views).getByRole('radio', { name: 'Big chords' }));
    expect(localStorage.getItem(BIG_CHORDS_KEY)).toBe('1');
    expect(document.querySelector('[data-follow-chord-readout]')).not.toBeNull();
    expect(sheet.getByRole('button', { name: 'Bigger text' })).toBeTruthy();
    expect(sheet.getByText('My key')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Exit Live' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('Options › Connection: Internet is not on when there is no signal, though the live channel hasn’t noticed yet', () => {
    stage(live({ connected: true }).controls);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Options' }));
    const dot = () => sheet.getByText('Internet').parentElement!.textContent;
    expect(dot()).toContain('Internet · On');
    act(() => reportNetworkStatus(false));
    expect(dot()).toContain('Internet · Off');
  });

  it('Options › Full screen keeps the live screen (no old Song only layer)', () => {
    stage(live().controls);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('switch', { name: /^Full screen/ }));
    expect(document.documentElement.hasAttribute(STAGE_FULL_ATTR)).toBe(true);
    expect(document.querySelector('[data-v2-strip]')).not.toBeNull();
    expect(document.querySelector('[data-v2-transport]')).not.toBeNull();
  });

  it('the band flag arriving after Stage opened still brings the song up (not when a view was picked)', () => {
    const off = live({ v2: false }).controls;
    const view = stage(off);
    expect(document.querySelector('[data-v2-strip]')).toBeNull();
    view.rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} bandId="band-1" live={{ ...off, v2: true }} onClose={onClose} />);
    expect(document.querySelector('[data-v2-strip]')).not.toBeNull();
    cleanup();
    const again = stage(off);
    fireEvent.click(within(screen.getByRole('tablist', { name: 'Setlist' })).getAllByRole('tab')[0]);
    again.rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} bandId="band-1" live={{ ...off, v2: true }} onClose={onClose} />);
    expect(document.querySelector('[data-v2-strip]')).toBeNull();
  });

  it('controlled song view (the app shares it with the Laptop pose): live v2 asks for the song', () => {
    const change = vi.fn();
    render(
      <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={live().controls} songOpen={false} onSongOpenChange={change} onClose={onClose} />,
    );
    expect(change).toHaveBeenCalledWith(true);
  });

  it('over the song only what the song needs: My notes and Play audio here are in Options, Stop only in the transport', async () => {
    const regia = (on: boolean) =>
      ({ available: true, on, heldBy: null, lostTo: null, status: 'ready', audio: {}, failed: [], readiness: { withAudio: 0, ready: 0, missing: 0, noAudio: 2 }, cached: new Set(), nowPlaying: null }) as unknown as StageRegia;
    localStorage.setItem('bw-my-notes-info-seen', '1');
    const leader = live({ isLeader: true, canReorder: true });
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={leader.controls} regia={regia(false)} onClose={onClose} />);
    expect(screen.queryByText('Press Play: the band is counted in, then the song starts')).toBeNull();
    expect(screen.queryByLabelText('My notes')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Playback: run the tracks from here' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Options' }));
    expect(sheet.getByLabelText('My notes')).toBeTruthy();
    // Easy to find for the one who needs it: the first row (it was the last of a long list).
    const way = sheet.getByRole('button', { name: 'Playback: run the tracks from here' });
    expect(way).toHaveTextContent('PlaybackPlay the band’s audio from this device');
    expect(document.querySelector('[data-v2-options-sheet]')!.firstElementChild).toContainElement(way);
    // "Note" picks a line on the song: the sheet gets out of the way.
    fireEvent.click(sheet.getByRole('button', { name: 'Add note' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull());
    cleanup();
    // This device plays the audio: its player stays on screen.
    localStorage.setItem('bw-regia-full-v1', '0');
    const running = live({ isLeader: true, canReorder: true }, { ...playing(2_500), from: 'leader-phone' });
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={running.controls} regia={regia(true)} onClose={onClose} />);
    // Nothing over the song while it just plays (the design): Hold and Tap tempo are in Options.
    expect(document.querySelector('[data-follow-strip]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hold' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const tools = within(document.querySelector('[data-v2-leader-tools]') as HTMLElement);
    expect(tools.getByRole('button', { name: 'Hold' })).toBeTruthy();
    expect(tools.getByRole('button', { name: 'Tap tempo' })).toBeTruthy();
    expect(tools.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('turning the Regia on from Options closes the sheet: the Regia\'s full screen is not under it (gate 12-03)', async () => {
    const regia = (on: boolean) =>
      ({ available: true, on, heldBy: null, lostTo: null, status: 'ready', audio: {}, failed: [], readiness: { withAudio: 0, ready: 0, missing: 0, noAudio: 2 }, cached: new Set(), nowPlaying: null, positionMs: 0, durationMs: 0 }) as unknown as StageRegia;
    const leader = live({ isLeader: true, canReorder: true });
    const view = (on: boolean) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={leader.controls} regia={regia(on)} onClose={onClose} />;
    const { rerender } = render(view(false));
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(screen.getByRole('dialog', { name: 'Options' })).toBeTruthy();
    // "Playback: run the tracks from here" turned it on: its full screen opens.
    rerender(view(true));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull());
  });

  it('offline shows on the live screen: Offline, via Bluetooth, or the saved pack\'s time', () => {
    stage(live({ connected: false, isLeader: true }).controls);
    expect(document.querySelector('[data-v2-strip] [data-v2-offline]')).toHaveTextContent(/^Offline$/);
    cleanup();
    // On my own: nobody to follow, so nothing is lost.
    stage(live({ connected: false, followMode: 'own', following: false }).controls);
    expect(document.querySelector('[data-v2-strip] [data-v2-offline]')).toHaveTextContent(/^Offline$/);
    cleanup();
    stage(live({ connected: false, bluetooth: 'connected' }).controls);
    expect(document.querySelector('[data-v2-offline]')).toHaveTextContent('Offline · Bluetooth');
    cleanup();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ connected: false, bluetooth: 'connected' }).controls} offlineFrom="2026-11-27T20:15:00Z" onClose={onClose} />);
    expect(document.querySelector('[data-v2-offline]')?.textContent).toMatch(/^Offline · /);
    cleanup();
    // Wide: in the title row.
    size(1194, 834);
    stage(live({ connected: false }).controls);
    expect(document.querySelector('[data-v2-title-row] [data-v2-offline]')).toHaveTextContent('Offline');
    cleanup();
    // Online: nothing.
    stage(live().controls);
    expect(document.querySelector('[data-v2-offline]')).toBeNull();
  });

  // Walk 5, Z5: Bluetooth was on, nobody had joined it, and Live said the band was there.
  it.each([
    [0, 'Offline'],
    [1, 'Offline · Bluetooth'],
    [undefined, 'Offline · Bluetooth'],
  ])('leading by Bluetooth with no signal, %s phones on it: %s', (bluetoothFollowers, says) => {
    stage(live({ isLeader: true, connected: false, bluetooth: 'leading', bluetoothFollowers }).controls);
    expect(document.querySelector('[data-v2-offline]')!.textContent).toBe(says);
  });

  it('the signal drops in the middle of a song: the Bluetooth line waits for the next one, and what goes away keeps its place', () => {
    const view = (over: Partial<StageLiveControls>) => (
      <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ isLeader: true, bluetooth: 'leading', bluetoothFollowers: 2, ...over }).controls} onClose={onClose} />
    );
    const line = () => screen.queryByTestId('stage-ble-notice');
    const { rerender } = render(view({}));
    expect(line()).toBeNull();
    act(() => reportNetworkStatus(false));
    // The line of who leads says it at once; nothing is put over the words being read.
    expect(document.querySelector('[data-v2-offline]')).toHaveTextContent('Offline');
    expect(line()).toBeNull();
    // The next song: the line is there with it.
    rerender(view({ index: 1 }));
    expect(line()).toHaveTextContent('2 phones connected to you');
    // It keeps up with the facts, in its place.
    rerender(view({ index: 1, bluetoothFollowers: 1 }));
    expect(line()).toHaveTextContent('1 phone connected to you');
    // Back online: nothing is said any more, the words stay where they are until the next song.
    act(() => reportNetworkStatus(true));
    expect(line()).toBeNull();
    expect(document.querySelector('[data-ble-notice-place]')).toHaveClass('invisible');
    rerender(view({ index: 0 }));
    expect(document.querySelector('[data-ble-notice-place]')).toBeNull();
  });

  it('a member with no signal and no Bluetooth link: said at once in the line of who leads, on the same song', () => {
    const view = (over: Partial<StageLiveControls>) => (
      <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ leaderName: 'Marcus', bluetooth: 'searching', fixBluetooth: vi.fn(), ...over }).controls} offlineFrom="2026-11-27T20:15:00Z" onClose={onClose} />
    );
    const status = () => document.querySelector('[data-v2-status]')!.textContent;
    const { rerender } = render(view({}));
    // (The pack's time stays the word for who still follows.)
    act(() => reportNetworkStatus(false));
    expect(status()).toBe('Offline · alone');
    rerender(view({ bluetooth: 'outdated' }));
    expect(status()).toBe('Offline · alone');
    rerender(view({ bluetooth: 'bt-off' }));
    expect(status()).toBe('Offline · alone');
    expect(screen.queryByTestId('stage-ble-notice')).toBeNull();
    // Why, and what to do, is one tap away, whole.
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(within(screen.getByRole('dialog', { name: 'Options' })).getByTestId('stage-ble-notice')).toHaveTextContent('Bluetooth is off');
    // Linked, in any of its states: the band is followed.
    rerender(view({ bluetooth: 'connected' }));
    expect(status()).not.toMatch(/not following/);
    rerender(view({ bluetooth: 'old-leader' }));
    expect(status()).not.toMatch(/not following/);
    // The leader leads: never "not following".
    rerender(view({ isLeader: true, bluetooth: 'searching' }));
    expect(status()).not.toMatch(/not following/);
  });

  it('a longer Bluetooth sentence, or one with a button, waits for the next song; the button\'s line keeps its height', () => {
    const view = (over: Partial<StageLiveControls>) => (
      <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ connected: false, bluetooth: 'searching', fixBluetooth: vi.fn(), ...over }).controls} onClose={onClose} />
    );
    const line = () => screen.queryByTestId('stage-ble-notice');
    const place = () => document.querySelector('[data-ble-notice-place]');
    const { rerender } = render(view({}));
    expect(line()).toHaveTextContent('Not connected: ask the leader to join');
    rerender(view({ bluetooth: 'outdated' }));
    expect(line()).toBeNull();
    expect(place()).toHaveClass('invisible');
    rerender(view({ bluetooth: 'outdated', index: 1 }));
    expect(line()).toHaveTextContent('This device and the leader have different setlists');
    // Its place stays as tall as it was.
    rerender(view({ bluetooth: 'connected', index: 1 }));
    expect(line()).toHaveTextContent("Connected to the leader's phone");
    expect(place()).toHaveTextContent('This device and the leader have different setlists');
    // One with a button: the place holds the button's height too.
    rerender(view({ bluetooth: 'denied', index: 0 }));
    expect(within(line()!).getByRole('button', { name: 'Allow' })).toBeTruthy();
    rerender(view({ bluetooth: 'connected', index: 0 }));
    expect(place()!.querySelector('.min-h-11')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('Bluetooth not allowed: asked at once, while Live opens on the first song', () => {
    const view = (bluetooth: StageLiveControls['bluetooth']) => (
      <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ bluetooth, fixBluetooth: vi.fn() }).controls} onClose={onClose} />
    );
    const { rerender } = render(view('off'));
    expect(screen.queryByTestId('stage-ble-notice')).toBeNull();
    rerender(view('denied'));
    expect(within(screen.getByTestId('stage-ble-notice')).getByRole('button', { name: 'Allow' })).toBeTruthy();
  });

  it('beside a wide title, whatever is said about the signal wraps in the room it always has', () => {
    size(1194, 834);
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ connected: false, bluetooth: 'connected' }).controls} offlineFrom="2026-11-27T20:15:00Z" onClose={onClose} />);
    const status = document.querySelector('[data-v2-title-row] [data-v2-status]')!;
    const words = within(status as HTMLElement).getByText(/^Offline · /);
    // Its words never decide the width (the e2e test measures it); they are never cut.
    expect(words.parentElement).toHaveClass('w-0', 'min-w-full');
    expect(words).not.toHaveClass('truncate');
    expect(status.querySelector('[data-room]')?.getAttribute('data-room')).toBe('Offline · Bluetooth');
  });

  it('no signal when Live opens: the app\'s bar says where the songs come from, Live only that it is offline', () => {
    const offline = () => document.querySelector('[data-v2-offline]')?.textContent;
    reportNetworkStatus(false);
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({ connected: false, isLeader: true }).controls} offlineFrom="2026-11-27T20:15:00Z" onClose={onClose} />);
    expect(offline()).toBe('Offline');
    cleanup();
    // The leader, before the live channel noticed: not "Leading".
    stage(live({ isLeader: true }).controls);
    expect(offline()).toBe('Offline');
    act(() => reportNetworkStatus(true));
    expect(document.querySelector('[data-v2-status]')).toHaveTextContent('Leading');
  });

  it.each([[390, 844], [1194, 834]])('a song removed from the setlist while it is on (%i×%i): said in place of who leads, the song and Next as they were', (w, h) => {
    size(w, h);
    stage(live({ leaderName: 'Marcus', removed: 'Canal Street' }).controls);
    const status = document.querySelector('[data-v2-status]')!;
    expect(status).toHaveTextContent('Removed from the setlist');
    expect(status).not.toHaveTextContent('Marcus');
    expect(screen.getByText('Canal Street was removed from the setlist')).toHaveAttribute('role', 'status');
    expect(screen.getAllByText(/Valerie/).length).toBeGreaterThan(0);
  });

  it('that song put back (its row is a new one): the words stay where they were; another song starts at its top', () => {
    const had = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');
    const top = vi.fn();
    Element.prototype.scrollTo = top as unknown as Element['scrollTo'];
    try {
      const rowKey = (id: string | undefined) => (id === 'r9' ? 'r1' : id);
      const ui = (list: StageSong[], over: Partial<StageLiveControls>) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={list} bandId="band-1" live={{ ...live().controls, rowKey, ...over }} onClose={onClose} />;
      const view = render(ui(songs, { removed: 'Canal Street' }));
      const tops = () => top.mock.calls.filter(([o]) => o?.top === 0 && o?.left === undefined).length;
      const was = tops();
      view.rerender(ui([songs[1], { ...songs[0], id: 'r9' }], { index: 1 }));
      expect(tops()).toBe(was);
      view.rerender(ui([songs[1], { ...songs[0], id: 'r9' }], { index: 0 }));
      expect(tops()).toBeGreaterThan(was);
    } finally {
      if (had) Object.defineProperty(Element.prototype, 'scrollTo', had);
      else delete (Element.prototype as { scrollTo?: unknown }).scrollTo;
    }
  });

  it('over the words: who leads, the key and the tempo; the signal dropping changes the words there, adds no row', () => {
    const rows = () => document.querySelector('[data-v2-strip]')!.children.length;
    stage(live({ isLeader: true }).controls);
    const online = rows();
    expect(document.querySelector('[data-v2-status]')).toHaveTextContent('Leading');
    expect(document.querySelector('[data-v2-strip-facts]')).toHaveTextContent('C · Count-in · 120 BPM');
    cleanup();
    stage(live({ isLeader: true, connected: false }).controls);
    expect(rows()).toBe(online);
    expect(document.querySelectorAll('[data-v2-status]')).toHaveLength(1);
    expect(document.querySelector('[data-v2-status]')).toHaveTextContent(/^Offline$/);
    cleanup();
    stage(live({ leaderName: 'Marcus' }).controls);
    expect(document.querySelector('[data-v2-status]')).toHaveTextContent('Following Marcus');
  });

  it.each([['a phone', 360, 740], ['iPad landscape', 1194, 834], ['iPad portrait', 834, 1194]])('%s: in another key for this setlist, the song says by how much, also when read aloud; mine comes first when I moved it', (_, w, h) => {
    size(w, h);
    const inD = [{ ...songs[0], key: 'D', ownKey: 'C' }, ...songs.slice(1)];
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={inD} bandId="band-1" live={live().controls} onClose={onClose} />);
    const facts = () => document.querySelector('[data-v2-facts]')!;
    expect(facts().querySelector('[data-moved]')).toHaveTextContent('D +2');
    expect(facts()).toHaveTextContent(/· 120 BPM$/);
    expect(screen.getByRole('button', { name: /^01\/\d\d Canal Street, D, 2 semitones up from C\. Next: .*Open the setlist$/ })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: 'Up a semitone' }));
    // Mine too says how far it is from the song's own key.
    expect(facts()).toHaveTextContent(/^My key (D♯|E♭) \+3.* · 120 BPM$/);
    expect(facts().querySelector('[data-moved="3"]')).toBeTruthy();
  });

  it.each([['a phone', 360, 740], ['iPad landscape', 1194, 834], ['iPad portrait', 834, 1194]])('%s: over uploaded pages, the key they are printed in comes after the one being played', (_, w, h) => {
    size(w, h);
    const facts = () => document.querySelector('[data-v2-facts]')!;
    const show = (more: object) => {
      cleanup();
      localStorage.clear();
      const paper = { ...songs[0], score: 'https://files.example/canal-street.png', key: 'C', ...more };
      render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={[paper, ...songs.slice(1)]} bandId="band-1" live={live().controls} onClose={onClose} />);
    };
    const options = () => {
      if (!screen.queryByRole('dialog', { name: 'Options' })) fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
      return within(screen.getByRole('dialog', { name: 'Options' }));
    };
    const view = (name: string) => fireEvent.click(options().getByRole('radio', { name }));
    const mine = (name: string) => fireEvent.click(options().getByRole('button', { name }));
    show({});
    view('Score');
    // The same key: it isn't said twice.
    expect(facts()).toHaveTextContent(/^C · 120 BPM$/);
    mine('Up a semitone');
    expect(facts()).toHaveTextContent(/^My key (C♯|D♭) \+1.* · Pages in C · 120 BPM$/);
    // The words follow the key: nothing over them.
    view('Lyrics');
    expect(facts()).toHaveTextContent(/^My key (C♯|D♭) \+1.* · 120 BPM$/);
    // The setlist's key, also read aloud.
    show({ key: 'D', ownKey: 'C' });
    expect(facts()).not.toHaveTextContent('Pages in');
    view('Score');
    expect(facts()).toHaveTextContent(/D \+2.* · Pages in C · 120 BPM$/);
    if (w < 700) expect(document.querySelector('[data-v2-strip] [aria-description]')).toHaveAttribute('aria-description', 'D, 2 semitones up from C · Pages in C · 120 BPM');
    mine('Down a semitone');
    expect(facts()).toHaveTextContent(/^My key (C♯|D♭) \+1.* · Pages in C · 120 BPM$/);
    // Mine back on the page's own key: they agree.
    mine('Down a semitone');
    expect(facts()).toHaveTextContent(/^My key C · 120 BPM$/);
    // A link that opens outside puts no page on the screen.
    show({ key: 'D', ownKey: 'C', score: 'https://files.example/canal-street' });
    view('Score');
    expect(facts()).not.toHaveTextContent('Pages in');
  });

  it('a key moved in Options is only mine, and says so there and over the words', () => {
    stage(live().controls);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Options' }));
    expect(sheet.getByText('Only for you')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Up a semitone' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Up a semitone' }));
    expect(document.querySelector('[data-v2-strip-facts]')).toHaveTextContent(/^My key D \+2.* · 120 BPM$/);
  });

  it('track playing: the transport says "Track + band" under the state (this song only)', () => {
    const track = { on: false, status: 'idle', nowPlaying: { state: { playing: true, songId: 'r1' } } } as unknown as StageRegia;
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({}, playing(2_500)).controls} regia={track} onClose={onClose} />);
    expect(transport()).toHaveTextContent('Track + band');
    cleanup();
    const other = { on: false, status: 'idle', nowPlaying: { state: { playing: true, songId: 'r2' } } } as unknown as StageRegia;
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live({}, playing(2_500)).controls} regia={other} onClose={onClose} />);
    expect(transport()).not.toHaveTextContent('Track + band');
  });

  it('off (live_v2 false): the old Stage mode, unchanged', () => {
    stage(live({ v2: false }).controls);
    expect(document.querySelector('[data-v2-strip]')).toBeNull();
    expect(document.querySelector('[data-v2-transport]')).toBeNull();
    expect(screen.getByText('Live · Fri 27 Nov')).toBeTruthy();
  });
});

describe('Live v2 UI on wide screens (B\'s rail, the portrait top deck)', () => {
  const cued: StageSong[] = [songs[0], { ...songs[1], key: 'Eb', setlistStartCue: { who: { userId: 'u-marcus' }, how: 'drum_fill', bars: 1 } }];
  const crew = [
    { userId: 'u-me', name: 'Dana', instrument: 'Keys' },
    { userId: 'u-marcus', name: 'Marcus', instrument: 'Drums' },
  ];
  const wide = (l: StageLiveControls, list = cued, me = 'u-me') =>
    render(<StageMode title="Gig" dateLabel="Fri" venue="Harbor Lights" city="Hoboken, NJ" steps={[]} songs={list} bandId="band-1" live={l} crew={crew} currentUserId={me} onClose={onClose} />);

  it('iPad landscape: the side rail with the setlist and the cue under the next song; the transport has Options', () => {
    size(1194, 834);
    const { controls } = live({}, playing(2_500));
    wide(controls);
    expect(document.querySelector('[data-v2-strip]')).toBeNull();
    const rail = within(document.querySelector('[data-v2-rail]') as HTMLElement);
    expect(rail.getByText('Setlist · 2 songs')).toBeTruthy();
    expect(rail.getByText('Harbor Lights · Hoboken, NJ')).toBeTruthy();
    expect(rail.getByRole('button', { name: /Canal Street/ })).toHaveAttribute('aria-current', 'true');
    // Title, then artist, then the key, as in every song row.
    expect(rail.getByRole('button', { name: /Canal Street.*Nora Whitfield.*C$/ })).toBeTruthy();
    expect(rail.getByText('Marcus starts: drum fill · 1 bar')).toBeTruthy();
    fireEvent.click(rail.getByRole('button', { name: /Valerie/ }));
    expect(controls.select).toHaveBeenCalledWith(1);
    expect(document.querySelector('[data-v2-title-row]')).not.toBeNull();
    expect(within(transport()).getByRole('button', { name: 'Options' })).toBeTruthy();
    expect(document.querySelector('[data-stage-song-body] .columns-2')).not.toBeNull();
  });

  it('iPad portrait: the top deck (dots, title, section map, the cue line); lyrics in one column at 834', () => {
    size(834, 1194);
    wide(live({ isLeader: true, canReorder: true }).controls);
    const deck = within(document.querySelector('[data-v2-top-deck]') as HTMLElement);
    expect(deck.getByRole('button', { name: '01 Canal Street' })).toHaveAttribute('aria-current', 'true');
    expect(deck.getByText('Leading')).toBeTruthy();
    const cue = document.querySelector('[data-v2-top-deck] [data-v2-cue]') as HTMLElement;
    expect(cue.textContent).toBe('Next song 02 Valerie · Marcus starts: drum fill · 1 bar');
    // The label is in capitals, its cue is not: it can name a chord ("on Em7").
    expect(cue.querySelector('.normal-case')).toHaveTextContent('Marcus starts: drum fill · 1 bar');
    expect(document.querySelector('[data-v2-rail]')).toBeNull();
    expect(document.querySelector('[data-stage-song-body] .columns-2')).toBeNull();
    expect(within(transport()).getByRole('button', { name: 'Options' })).toBeTruthy();
  });

  // Dec 25: on a tablet, a computer and the Duo as a book nothing opened the setlist's own view, so the
  // leader could not skip a song, change the order or add one once a song had words.
  it.each([
    ['iPad landscape', 1194, 834],
    ['iPad portrait', 834, 1194],
  ])('%s: the song\'s name opens the setlist, with what the leader does there; the tab goes back to the song', (_, w, h) => {
    size(w, h);
    wide(live({ isLeader: true, canReorder: true, canStrike: true, toggleSkip: vi.fn() } as Partial<StageLiveControls>).controls);
    fireEvent.click(screen.getByRole('button', { name: '01/02 Canal Street. Next: Valerie. Open the setlist' }));
    expect(screen.getByRole('button', { name: 'Skip a song' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reorder Canal Street' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('tablist', { name: 'Setlist' })).getAllByRole('tab')[1]);
    expect(screen.queryByRole('button', { name: 'Skip a song' })).toBeNull();
    expect(document.querySelector('[data-v2-title-row]')).not.toBeNull();
  });

  it.each([
    ['a phone, the leader', 390, 844, true],
    ['a phone, a member', 390, 844, false],
    ['iPad landscape, the leader', 1194, 834, true],
    ['iPad portrait, a member', 834, 1194, false],
  ])('%s: a look at the setlist moves nothing for the band, and Back is the same line of the song', (_, w, h, isLeader) => {
    size(w, h);
    const { controls, countIn, playhead } = live({ isLeader }, playing(2_500));
    wide(controls);
    const body = () => document.querySelector('[data-stage-song-body]') as HTMLElement;
    body().scrollTop = 300;
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }));
    expect(body()).toBeNull();
    // The song goes on: what the leader can press there is Stop, never a Play that starts it from bar 1.
    expect(screen.queryByRole('button', { name: /^Play: / })).toBeNull();
    expect(!!screen.queryByRole('button', { name: 'Stop · Hold to stop' })).toBe(isLeader);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(body().scrollTop).toBe(300);
    for (const f of [controls.select, controls.go, controls.setFollowing, controls.stayHere, countIn.set, playhead.set]) expect(f).not.toHaveBeenCalled();
  });

  it.each([['the leader', true], ['a member', false]])('the setlist opened over the song keeps its bar at the bottom and its one way to follow: %s', (_, isLeader) => {
    size(390, 844);
    wide(live({ isLeader }).controls);
    const bar = () => [...document.querySelectorAll('[data-v2-transport] button')].map((b) => b.getAttribute('aria-label') ?? b.textContent);
    const song = bar();
    expect(song.length).toBeGreaterThan(2);
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }));
    expect(bar()).toEqual(song);
    expect(screen.getByRole('tab', { name: 'Song' })).toBeTruthy();
    if (!isLeader) expect(screen.getAllByText(/^Following/)).toHaveLength(1);
    // What was beside the old bar: the beat light, in Options.
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    expect(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('switch', { name: /Beat light/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('the stage manager starts the track: where it is shows inside the transport, no row pushes the words down', () => {
    size(390, 844);
    const { controls } = live({}, playing(2_500));
    const file = (over = {}) => ({ on: false, status: 'idle', nowPlaying: { receivedAt: Date.now(), state: { playing: true, songId: 'r1', title: 'Canal Street', positionMs: 72_000, durationMs: 238_000, ...over } } }) as unknown as StageRegia;
    const ui = (regia?: StageRegia) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={cued} bandId="band-1" live={controls} regia={regia} onClose={onClose} />;
    const { rerender } = render(ui());
    const above = () => {
      const all = [...document.querySelectorAll('[data-bw-stage] *')];
      return all.indexOf(document.querySelector('[data-stage-song-body]')!);
    };
    const before = above();
    rerender(ui(file()));
    expect(transport()).toHaveTextContent('Track + band · 1:12 / 3:58');
    expect(above()).toBe(before);
    rerender(ui(file({ playing: false })));
    expect(transport()).toHaveTextContent('Paused · 1:12 / 3:58');
    // Run out: nobody paused it (walk 16).
    rerender(ui(file({ playing: false, positionMs: 238_000 })));
    expect(transport()).toHaveTextContent('End of the song · 3:58 / 3:58');
    expect(transport()).not.toHaveTextContent('Paused');
    // The leader is on another song than the file: the transport says what it always does.
    rerender(ui(file({ songId: 'r2' })));
    expect(transport()).not.toHaveTextContent('1:12');
  });

  it('a tablet on its side: under the setlist the first chord is there before Play, so no song gives up its row', () => {
    size(1194, 834);
    const ui = (l: StageLiveControls) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={cued} bandId="band-1" live={l} onClose={onClose} />;
    const { rerender } = render(ui(live().controls));
    const foot = () => [...document.querySelector('[data-v2-rail]')!.lastElementChild!.children].map((c) => c.tagName);
    expect(document.querySelector('[data-v2-rail] [data-v2-now-next]')).toHaveTextContent('First chordC');
    const stopped = foot();
    rerender(ui(live({}, playing(2_500)).controls));
    expect(foot()).toEqual(stopped);
  });

  // Second walk, 2-E E5: the song was over, and under the setlist it still said "Song ends in 1 bar" beside an empty NOW.
  it.each([['on its side', 1194, 834, '[data-v2-rail]'], ['held upright', 744, 1133, '[data-v2-top-deck]']])('a tablet %s, the song over: no bar count and no empty NOW, and the setlist stays where it is', (_, w, h, box) => {
    size(w, h);
    const ui = (l: StageLiveControls) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={cued} bandId="band-1" live={l} onClose={onClose} />;
    const { rerender } = render(ui(live({}, playing(2_500)).controls));
    const at = () => document.querySelector(box) as HTMLElement;
    const foot = () => [...at().lastElementChild!.children].map((c) => c.tagName);
    const running = foot();
    expect(at()).toHaveTextContent(/Bar \d/);
    rerender(ui(live({}, playing(600_000)).controls));
    expect(at()).not.toHaveTextContent(/Song ends in|Bar \d/);
    expect(at().querySelector('[data-v2-now-next]')).toHaveClass('invisible');
    if (box === '[data-v2-rail]') expect(foot()).toEqual(running);
  });

  it('a tablet held upright: the first chord holds the place of NOW, so Play moves no word', () => {
    size(744, 1133);
    const ui = (l: StageLiveControls) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={cued} bandId="band-1" live={l} onClose={onClose} />;
    const { rerender } = render(ui(live().controls));
    const rows = () => [...document.querySelector('[data-v2-top-deck]')!.children].map((c) => c.childElementCount > 0);
    const box = () => document.querySelector('[data-v2-top-deck] [data-v2-now-next]')!;
    expect(box()).toHaveTextContent('First chord');
    expect(box().querySelector('[data-v2-next-chord]')).toHaveTextContent('C');
    const stopped = rows();
    rerender(ui(live({}, playing(2_500)).controls));
    expect(box().querySelector('[aria-label^="Now:"]')).not.toBeNull();
    expect(rows()).toEqual(stopped);
  });

  it.each([
    ['iPad landscape', 1194, 834],
    ['iPad portrait', 834, 1194],
  ])('%s: a song with chords in its lyrics and no chart: its first chord is there before Play too, so Play moves no word', (_, w, h) => {
    size(w, h);
    const words = [{ ...cued[0], chart: undefined }, cued[1]];
    const ui = (l: StageLiveControls) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={words} bandId="band-1" live={l} onClose={onClose} />;
    const { rerender } = render(ui(live().controls));
    expect(document.querySelector('[data-v2-now-next]')).toHaveTextContent('First chordC');
    rerender(ui(live({}, playing(-1_500)).controls));
    expect(document.querySelector('[data-v2-now-next]')).toHaveTextContent('First chordC');
    rerender(ui(live({}, playing(2_500)).controls));
    expect(document.querySelector('[data-v2-now-next] [aria-label^="Now:"]')).not.toBeNull();
  });

  it('the cue is mine: a lime "You start" card in the top deck', () => {
    size(1024, 1366);
    wide(live().controls, cued, 'u-marcus');
    const cue = document.querySelector('[data-v2-cue]') as HTMLElement;
    expect(cue).toHaveAttribute('data-cue-mine');
    expect(cue).toHaveTextContent('You start: drum fill · 1 bar');
    expect(document.querySelector('[data-stage-song-body] .columns-2')).not.toBeNull();
  });

  it('the live screen\'s own box decides, not the window: in the detail pane beside a hub (790 × 834) it is the top deck', () => {
    size(1194, 834);
    const real = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return this.hasAttribute('data-bw-stage') ? ({ width: 790, height: 834, top: 0, left: 0, right: 790, bottom: 834, x: 0, y: 0, toJSON() {} } as DOMRect) : real.call(this);
    };
    try {
      wide(live().controls);
      expect(document.querySelector('[data-v2-top-deck]')).not.toBeNull();
      expect(document.querySelector('[data-v2-rail]')).toBeNull();
      // The deck says where we are: no second Up next card under it.
      expect(document.querySelector('[data-up-next]')).toBeNull();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = real;
    }
  });

  // Bar 2 of the chart is F, but the lyrics shown hold [C] over the whole verse.
  const nowBox = () => (document.querySelector('[data-v2-now-next] [aria-label^="Now:"]') as HTMLElement | null)?.getAttribute('aria-label');
  const lit = (kind: 'now' | 'next') => {
    const el = document.querySelector(`[data-stage-song-body] [data-follow-chord="${kind}"]`);
    // A lyric chord is the chord over its word: read the chord, not the word.
    return (el?.querySelector('.bw-chord') ?? el)?.textContent?.trim();
  };

  it('NOW is the chord lit in the lyrics on screen (same tick, same position)', async () => {
    size(1194, 834);
    wide(live({}, playing(2_500)).controls);
    await waitFor(() => expect(lit('now')).toBeTruthy());
    expect(lit('now')).toBe('C');
    expect(nowBox()).toBe(`Now: ${lit('now')}`);
  });

  it.each([
    ['iPad landscape', 1194, 834],
    ['iPad portrait', 834, 1194],
  ])('%s: the big chords are in the key of the words, set for this gig or moved by me', async (_, w, h) => {
    size(w, h);
    const inD = [{ ...cued[0], key: 'D', ownKey: 'C' }, cued[1]];
    const ui = (l: StageLiveControls) => <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={inD} bandId="band-1" live={l} onClose={onClose} />;
    const { rerender } = render(ui(live().controls));
    expect(document.querySelector('[data-v2-now-next]')).toHaveTextContent('First chordD');
    rerender(ui(live({}, playing(2_500)).controls));
    await waitFor(() => expect(lit('now')).toBe('D'));
    expect(nowBox()).toBe('Now: D');
    fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: 'Up a semitone' }));
    await waitFor(() => expect(lit('now')).toMatch(/^(D♯|E♭)$/));
    expect(nowBox()).toBe(`Now: ${lit('now')}`);
  });

  it('the outline in the lyrics is the NEXT chord the deck names (the change, not a repeat)', async () => {
    size(1194, 834);
    // The verse's second line starts on C again (bar 3, 4 s): a repeat, not a change.
    const repeat: StageSong[] = [{ ...songs[0], lyrics: '# Verse\n[C]Walking down\n[C]To the river\n# Chorus\n[F]Hold on' }, cued[1]];
    const nextBox = () => document.querySelector('[data-v2-now-next] [data-v2-next-chord]')?.textContent?.trim();
    // 0.4 beats before that second C: nothing outlined, NEXT is F.
    const first = wide(live({}, playing(3_800)).controls, repeat);
    await waitFor(() => expect(lit('now')).toBe('C'));
    expect(nextBox()).toBe('F');
    expect(lit('next')).toBeUndefined();
    first.unmount();
    // 0.4 beats before the chorus' F (8 s): the outline is F, as NEXT says.
    wide(live({}, playing(7_800)).controls, repeat);
    await waitFor(() => expect(lit('next')).toBeTruthy());
    expect(lit('next')).toBe('F');
    expect(nextBox()).toBe(lit('next'));
  });

  it('NOW is the bar lit in the chart when the chart is what shows', async () => {
    localStorage.setItem('bw-song-view', 'structure');
    size(834, 1194);
    wide(live({}, playing(2_500)).controls);
    await waitFor(() => expect(lit('now')).toBeTruthy());
    expect(lit('now')).toBe('F');
    expect(nowBox()).toBe(`Now: ${lit('now')}`);
  });

  it('keys keep their case and accidentals (E♭, not EB), in the rail, the title row and Up next', () => {
    size(1194, 834);
    const flat: StageSong[] = [{ ...songs[0], key: 'Ebm' }, { ...cued[1], key: 'Ab' }];
    wide(live().controls, flat);
    const rail = document.querySelector('[data-v2-rail]') as HTMLElement;
    const railKey = Array.from(rail.querySelectorAll('span')).find((s) => s.textContent === 'A♭') as HTMLElement;
    // (Under the title, in the letters of the artist's line: nothing there writes in capitals.)
    expect(railKey.closest('[class*="uppercase"], [class*="bw-label"]')).toBeNull();
    const facts = Array.from(document.querySelectorAll('[data-v2-title-row] span')).find((s) => s.textContent?.startsWith('E♭m')) as HTMLElement;
    expect(facts.className).toMatch(/normal-case/);
    expect(document.body.textContent).not.toMatch(/Eb|Ab/);
    // ♭ is drawn at the letters' size (Geist has no glyph for it); the character stays for text.
    expect(facts.querySelector('[data-acc] [data-acc-glyph="flat"]')).not.toBeNull();
    expect(railKey.querySelector('[data-acc] .bw-acc-char')?.textContent).toBe('♭');
  });

  // (But for the next title on the phone's strip: one line there, the same height for every song.)
  it.each([[1194, 834], [834, 1194], [390, 844]])('a long name is never cut, now or next (%i × %i)', (w, h) => {
    size(w, h);
    const long = 'The Long Way Home Through Greenpoint on a Sunday Night';
    const two = [cued[0], { ...cued[1], title: long }];
    const { rerender } = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={two} bandId="band-1" live={live().controls} onClose={onClose} />);
    const cut = () =>
      [...document.querySelectorAll('[data-v2-rail] *, [data-v2-top-deck] *, [data-v2-title-row] *')]
        .filter((e) => e.textContent?.includes(long) && /truncate|line-clamp/.test(e.getAttribute('class') ?? ''))
        .map((e) => e.className);
    expect(document.querySelector('[data-bw-stage]')).toHaveTextContent(long);
    expect(cut()).toEqual([]);
    rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={two} bandId="band-1" live={live({ index: 1 }).controls} onClose={onClose} />);
    expect(cut()).toEqual([]);
  });

  it('a phone keeps the strip', () => {
    size(390, 844);
    wide(live().controls);
    expect(document.querySelector('[data-v2-strip]')).not.toBeNull();
    expect(document.querySelector('[data-v2-top-deck]')).toBeNull();
    expect(within(transport()).queryByRole('button', { name: 'Options' })).toBeNull();
  });
});
