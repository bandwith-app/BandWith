import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles } from '../StageCountIn';
import { BIG_CHORDS_KEY } from '../StageV2';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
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
  __resetCountInStyles();
});
beforeEach(() => {
  localStorage.clear();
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
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, chart, lyrics: '# Verse\n[C]Walking down\n# Chorus\n[F]Hold on' },
  { id: 'r2', songId: 's2', title: 'Valerie', bpm: 112, lyrics: 'Well sometimes' },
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
    expect(screen.queryByText('Stage mode · Fri 27 Nov')).toBeNull();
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
    expect(controls.stayHere).toHaveBeenCalled();
  });

  it('member peeking: "Back now · auto in N s" and Stay here on the strip', () => {
    const { controls } = live({ followMode: 'peeking', following: false, peekUntil: Date.now() + 6_000 });
    stage(controls);
    const back = within(transport()).getByRole('button', { name: /^Back to live now/ });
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
    expect(play).toHaveTextContent('Count-in · 120 BPM');
    fireEvent.click(play);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1', bpm: 120 }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
    cleanup();
    const running = live({ isLeader: true, canReorder: true }, { ...playing(2_500), from: 'leader-phone' });
    stage(running.controls);
    fireEvent.click(within(transport()).getByRole('button', { name: 'Stop the song for everyone' }));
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
    expect(sheet.getByText('Transpose')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Exit live' }));
    expect(onClose).toHaveBeenCalled();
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
    expect(screen.queryByText('Stage manager: play audio here')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Options' }));
    expect(sheet.getByLabelText('My notes')).toBeTruthy();
    expect(sheet.getByText('Stage manager: play audio here')).toBeTruthy();
    // "Note" picks a line on the song: the sheet gets out of the way.
    fireEvent.click(sheet.getByRole('button', { name: 'Add note' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull());
    cleanup();
    // This device plays the audio: its player stays on screen.
    const running = live({ isLeader: true, canReorder: true }, { ...playing(2_500), from: 'leader-phone' });
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={running.controls} regia={regia(true)} onClose={onClose} />);
    const strip = document.querySelector('[data-follow-strip]') as HTMLElement;
    expect(within(strip).getByRole('button', { name: 'Hold' })).toBeTruthy();
    expect(within(strip).queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('off (live_v2 false): the old Stage mode, unchanged', () => {
    stage(live({ v2: false }).controls);
    expect(document.querySelector('[data-v2-strip]')).toBeNull();
    expect(document.querySelector('[data-v2-transport]')).toBeNull();
    expect(screen.getByText('Stage mode · Fri 27 Nov')).toBeTruthy();
  });
});
