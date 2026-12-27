import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, waitFor, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

// The repertoire offered in the "not in the setlist" sheet (made up, New York).
vi.mock('@/lib/services/songs', async () => ({
  ...(await vi.importActual<typeof import('@/lib/services/songs')>('@/lib/services/songs')),
  getSongs: vi.fn(async () => ({ data: [{ id: 's9', title: 'Empire State of Mind', audio_url: 'sb://song-files/b/audio/9.mp3' }], error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// The Regia bar in Stage (its full screen has its own tests: StageRegiaFull.test.tsx).
beforeEach(() => localStorage.setItem('bw-regia-full-v1', '0'));
afterEach(cleanup);

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Volare', audio: 'sb://song-files/b/audio/1.mp3' },
  { id: 'r2', songId: 's2', title: 'Azzurro', audio: 'sb://song-files/b/audio/2.mp3' },
  { id: 'r3', songId: 's3', title: 'Senza audio' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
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
  ...over,
});

const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true,
    on: false,
    turnOn: vi.fn(),
    turnOff: vi.fn(),
    heldBy: null,
    lostTo: null,
    dismissLost: vi.fn(),
    readiness: { withAudio: 2, ready: 2, missing: 0, noAudio: 1 },
    downloading: null,
    cached: new Set(),
    audio: {
      'sb://song-files/b/audio/1.mp3': { state: 'ready' },
      'sb://song-files/b/audio/2.mp3': { state: 'ready' },
    },
    failed: [],
    retry: vi.fn(),
    nextPlayable: 1,
    checking: false,
    error: null,
   
    output: null,
    outputWarning: null,
    status: 'ready',
    positionMs: 0,
    durationMs: null,
    loadedId: null,
    nextIndex: 1,
    play: vi.fn(),
    toggle: vi.fn(),
    stop: vi.fn(),
    playExtra: vi.fn(),
    nowPlaying: null,
    ...over,
  }) as StageRegia;

const renderStage = (r: StageRegia, l: StageLiveControls = live()) =>
  render(<StageMode title="Festa" dateLabel="Sat 21 Nov" steps={[]} songs={songs} bandId="b1" live={l} regia={r} onClose={vi.fn()} />);

/** 2.0: set once, so it is in Live's Options. */
const openOptions = () => fireEvent.click(screen.getByRole('button', { name: 'Options' }));

describe('Live: the Regia (stage manager mode)', () => {
  it('an admin turns it on from Stage mode', () => {
    const r = regia();
    renderStage(r);
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Stage manager: play audio here' }));
    expect(r.turnOn).toHaveBeenCalledOnce();
  });

  it('asks before taking it over from another admin', () => {
    const r = regia({ heldBy: 'Marco' });
    renderStage(r);
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Stage manager: play audio here' }));
    expect(r.turnOn).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Marco’s device is the stage manager');
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }));
    expect(r.turnOn).toHaveBeenCalledOnce();
  });

  it('on: the card with its readiness, each song’s own Play, and the main one at the bottom', () => {
    const r = regia({ on: true });
    renderStage(r);
    expect(screen.getByRole('region', { name: 'Stage manager' })).toHaveTextContent('Audio ready 2/2');
    const plays = screen.getAllByRole('button', { name: /^Play/ });
    expect(plays.map((b) => b.getAttribute('aria-label'))).toEqual(['Play Volare', 'Play Azzurro', 'Play in sync']);
    // …which plays the current song; a row's, its own.
    fireEvent.click(plays[2]);
    expect(r.play).toHaveBeenLastCalledWith(0);
    fireEvent.click(plays[1]);
    expect(r.play).toHaveBeenLastCalledWith(1);
  });

  it('warns when the sound comes from the device’s speaker', () => {
    renderStage(regia({ on: true, output: { kind: 'speaker', name: 'Speaker' }, outputWarning: 'speaker' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Plug in the cable to the mixer');
  });

  it('shows the output when it is fine', () => {
    renderStage(regia({ on: true, output: { kind: 'usb', name: 'USB-C to 3.5mm Adapter' } }));
    expect(screen.getByText(/Output: USB-C to 3.5mm Adapter/)).toBeTruthy();
  });

  it('a song off the setlist: the repertoire sheet opens', () => {
    renderStage(regia({ on: true }));
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Play a song not in the setlist' }));
    expect(screen.getByRole('dialog', { name: 'Play a song not in the setlist' })).toBeTruthy();
  });

  // Round 8 (Claude r7 nit): "changed meanwhile" was said only on the card,
  // behind the sheet; now the sheet says it, and opens again once the setlist reloaded.
  it('a song added while the setlist changed: the sheet opens again on the new setlist and says why', async () => {
    const r = regia({ on: true, playExtra: vi.fn(async () => 'changed' as const) });
    const view = renderStage(r);
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Play a song not in the setlist' }));
    fireEvent.click(await screen.findByRole('button', { name: /Empire State of Mind/ }));
    await act(async () => {});
    expect(r.playExtra).toHaveBeenCalledTimes(1);
    // The reload brings the other admin's setlist.
    view.rerender(<StageMode title="Festa" dateLabel="Sat 21 Nov" steps={[]} songs={songs.slice(0, 2)} bandId="b1" live={live()} regia={r} onClose={vi.fn()} />);
    const sheet = await screen.findByRole('dialog', { name: 'Play a song not in the setlist' });
    expect(within(sheet).getByText('The setlist changed meanwhile. Pick the song again.')).toBeTruthy();
  });

  it('changed, but the reload brings nothing new: the sheet still opens again, with the notice', async () => {
    const r = regia({ on: true, playExtra: vi.fn(async () => 'changed' as const) });
    renderStage(r);
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Play a song not in the setlist' }));
    fireEvent.click(await screen.findByRole('button', { name: /Empire State of Mind/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Play a song not in the setlist' }, { timeout: 3000 });
    expect(within(sheet).getByText('The setlist changed meanwhile. Pick the song again.')).toBeTruthy();
  });

  it('while the audio downloads: how far, overall and on each song', () => {
    renderStage(
      regia({
        on: true,
        readiness: { withAudio: 2, ready: 0, missing: 2, noAudio: 1 },
        downloading: { done: 0, total: 2, progress: 0.2 },
        audio: {
          'sb://song-files/b/audio/1.mp3': { state: 'downloading', progress: 0.4 },
          'sb://song-files/b/audio/2.mp3': { state: 'queued' },
        },
      }),
    );
    const card = screen.getByRole('region', { name: 'Stage manager' });
    expect(card).toHaveTextContent('Downloading 1/2 · 20%');
    expect(screen.getByRole('progressbar', { name: 'Downloading audio' })).toHaveAttribute('aria-valuenow', '20');
    expect(screen.getByText('Downloading · 40%').closest('li')).toHaveTextContent('Volare');
    expect(screen.getByText('Waiting to download').closest('li')).toHaveTextContent('Azzurro');
  });

  it('songs that can’t be downloaded: which, why, what to do, and Try again', () => {
    const r = regia({
      on: true,
      readiness: { withAudio: 2, ready: 1, missing: 1, noAudio: 1 },
      audio: { 'sb://song-files/b/audio/1.mp3': { state: 'ready' }, 'sb://song-files/b/audio/2.mp3': { state: 'failed', reason: 'link' } },
      failed: [{ title: 'Azzurro', reason: 'link' }],
    });
    renderStage(r);
    const card = screen.getByRole('region', { name: 'Stage manager' });
    expect(card).toHaveTextContent('Audio ready 1/2');
    // The list opens in its own sheet: the card keeps its size (short screens, every Duo posture).
    fireEvent.click(screen.getByRole('button', { name: '1 song can’t be downloaded' }));
    const sheet = screen.getByRole('dialog', { name: '1 song can’t be downloaded' });
    expect(sheet).toHaveTextContent('Azzurro');
    expect(sheet).toHaveTextContent('The link doesn’t give an audio file');
    expect(sheet).toHaveTextContent('Anyone with the link');
    expect(card).not.toHaveTextContent('Anyone with the link');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: '1 song can’t be downloaded' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '1 song can’t be downloaded' }));
    // Try again starts the downloads and closes the sheet: the card shows the progress.
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(r.retry).toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: '1 song can’t be downloaded' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Why “Azzurro” can’t be played' })).toBeTruthy();
  });

  // "Play next" there took everyone past a song still to play: Next, then Play.
  it('the current song has no audio: says so, and Play is still that song’s', () => {
    const r = regia({ on: true, nextPlayable: 0 });
    renderStage(r, live({ index: 2 }));
    const card = screen.getByRole('region', { name: 'Stage manager' });
    expect(card).toHaveTextContent('“Senza audio” has no audio: the band plays it live.');
    fireEvent.click(screen.getByRole('button', { name: 'Play in sync' }));
    expect(r.play).toHaveBeenCalledWith(2);
    expect(r.toggle).not.toHaveBeenCalled();
  });

  it('while it checks what is on the device: says so (not “need internet”)', () => {
    renderStage(regia({ on: true, checking: true, readiness: { withAudio: 2, ready: 0, missing: 2, noAudio: 1 } }));
    const card = screen.getByRole('region', { name: 'Stage manager' });
    expect(card).toHaveTextContent('Checking the audio…');
    expect(card).not.toHaveTextContent('need internet');
  });

  it('Play on a song still downloading: says to wait', () => {
    renderStage(regia({ on: true, loadedId: 'r1', status: 'error', error: { kind: 'load', title: 'Volare', reason: 'pending' } }));
    expect(screen.getByRole('region', { name: 'Stage manager' })).toHaveTextContent('“Volare” can’t be played. It’s still downloading: wait a moment, then press Play again.');
  });

  it('its link doesn’t answer: says so, with Try again', () => {
    const r = regia({ on: true, loadedId: 'r1', status: 'idle', error: { kind: 'load', title: 'Volare', reason: 'slow' }, tryAgain: vi.fn(async () => {}) });
    renderStage(r);
    expect(screen.getByRole('region', { name: 'Stage manager' })).toHaveTextContent('“Volare” can’t be played. The recording isn’t loading. The connection may be too weak.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(r.tryAgain).toHaveBeenCalledOnce();
  });

  it('the previous recording plays, the new one doesn’t come: said beside the progress line, in room it always has', () => {
    renderStage(regia({ on: true, loadedId: 'r1', status: 'playing', previous: 'refused' }));
    expect(screen.getByRole('region', { name: 'Stage manager' })).toHaveTextContent('Playing the previous recording. The new one can’t be opened.');
    // Not among the messages, which push what is under the card down.
    expect(screen.queryByTestId('regia-messages')).toBeNull();
    cleanup();
    renderStage(regia({ on: true, loadedId: 'r2', status: 'playing', previous: null }));
    expect(screen.getByRole('region', { name: 'Stage manager' })).not.toHaveTextContent('previous recording');
  });

  it('no song after it can play: the card says the band plays it live', () => {
    renderStage(regia({ on: true, nextPlayable: null }), live({ index: 2 }));
    expect(screen.getByRole('region', { name: 'Stage manager' })).toHaveTextContent('“Senza audio” has no audio: the band plays it live.');
  });

  it('Play failed: names the song, the reason and the fix', () => {
    renderStage(regia({ on: true, loadedId: 'r2', status: 'error', nextPlayable: null, error: { kind: 'load', title: 'Azzurro', reason: 'offline' } }));
    expect(screen.getByRole('region', { name: 'Stage manager' })).toHaveTextContent(
      '“Azzurro” can’t be played. No internet, and it isn’t on this device yet. It downloads once you’re back online.',
    );
  });

  // Plans L4 (219): the member an admin named for this event. Leads, saves nothing.
  it('a member named stage manager turns it on and plays, with nothing that saves to the setlist', () => {
    const r = regia();
    renderStage(r, live({ canEdit: false, canReorder: false }));
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Stage manager: play audio here' }));
    expect(r.turnOn).toHaveBeenCalled();
    cleanup();
    // On, back from its full screen: the Regia bar over the setlist.
    localStorage.setItem('bw-regia-full-v1', '0');
    renderStage(regia({ on: true }), live({ canEdit: false, canReorder: false }));
    // The same Play as for an admin.
    expect(screen.getAllByRole('button', { name: /^Play / }).length).toBeGreaterThan(0);
    // A song off the setlist adds a row to it: the admins' only.
    expect(screen.queryByRole('button', { name: 'Play a song not in the setlist' })).toBeNull();
    // No plan prompt on stage.
    expect(screen.queryByText(/upgrade|your plan|Pro\b/i)).toBeNull();
  });

  it('a member sees no Regia controls, only what is playing', () => {
    const r = regia({
      available: false,
      nowPlaying: {
        state: { seq: 1, from: 'x', on: true, name: 'Anna', songId: 'r2', title: 'Azzurro', playing: true, positionMs: 72_000, durationMs: 238_000 },
        receivedAt: Date.now(),
      },
    });
    renderStage(r, live({ isLeader: false, canReorder: false, canStrike: false, following: false, index: 0 }));
    screen.queryAllByRole('button', { name: 'Options' }).forEach((b) => fireEvent.click(b));
    expect(screen.queryByRole('button', { name: 'Stage manager: play audio here' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Play / })).toBeNull();
    const strip = screen.getByText(/Now playing · Azzurro/).closest('[role="status"]')!;
    expect(strip).toHaveTextContent('1:12 / 3:58');
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
  });
});

// Codex audit 12-17 (03 #1): the stage manager's Play on standby moves the band, so it takes the
// lead: asked first while someone leads (the same question as Take the lead), at once when nobody does.
describe('Live: the Regia on standby asks for the lead', () => {
  it('someone leads: Take the lead? opens; Take the lead takes it; Cancel drops the Play', () => {
    const takeLead = vi.fn();
    const cancelLeadAsk = vi.fn();
    const { unmount } = renderStage(
      regia({ on: true, leadAsk: 1, cancelLeadAsk }),
      live({ canTakeLead: true, takeLead, leaderHere: true, leaderName: 'Maya' }),
    );
    const body = screen.getByText('Maya leads now. They will be told, and the band follows you from this song.');
    const sheet = body.closest('[role="dialog"]') as HTMLElement;
    // (The sheet's own close and its Cancel button: both drop it.)
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Cancel' }).slice(-1)[0]);
    expect(cancelLeadAsk).toHaveBeenCalledTimes(1);
    expect(takeLead).not.toHaveBeenCalled();
    unmount();
    renderStage(regia({ on: true, leadAsk: 1, cancelLeadAsk }), live({ canTakeLead: true, takeLead, leaderHere: true, leaderName: 'Maya' }));
    const sheet2 = screen.getByText(/Maya leads now/).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet2).getByRole('button', { name: 'Take the lead' }));
    expect(takeLead).toHaveBeenCalledTimes(1);
  });

  it('nobody leads: the lead is taken once, no question', () => {
    const takeLead = vi.fn();
    const { rerender } = renderStage(regia({ on: true, leadAsk: 0, cancelLeadAsk: vi.fn() }), live({ canTakeLead: true, takeLead, leaderHere: false, leaderSeen: false }));
    rerender(<StageMode title="Festa" dateLabel="Sat 21 Nov" steps={[]} songs={songs} bandId="b1" live={live({ canTakeLead: true, takeLead, leaderHere: false, leaderSeen: false })} regia={regia({ on: true, leadAsk: 0, cancelLeadAsk: vi.fn() })} onClose={vi.fn()} />);
    expect(takeLead).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/leads now\. They will be told/)).toBeNull();
  });
});
