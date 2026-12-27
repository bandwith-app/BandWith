/**
 * A setlist can play a song in its own key (330), and each musician can read it in his (My key): Live
 * said the new key while a cued song's chords, and the chord a song starts on, stayed in the old one.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { startPlayhead } from '@/lib/playhead';
import { nowMs } from '@/lib/stageClick';
import { songFromRow } from '@/lib/livePack';
import { myKeyOf } from '@/lib/songPage/myKey';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const was = { w: window.innerWidth, h: window.innerHeight };
const size = (w: number, h: number) => Object.assign(window, { innerWidth: w, innerHeight: h });
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
});
afterEach(() => {
  cleanup();
  size(was.w, was.h);
});

const row = (n: number, title: string, key: string | null, song = {}, more = {}) =>
  songFromRow({ id: `r${n}`, song_id: `s${n}`, set_number: 1, position: n, key, song: { title, artist: 'Hudson Line', key: 'C', bpm: 120, lyrics: '[C]Paper boats on the [F]river', ...song }, ...more }, '') as StageSong;
const chart = { v: 1, source: 'ireal', title: 'First', key: 'C', time: '4/4', sections: [{ label: 'Verse', bars: Array.from({ length: 8 }, () => ({ chords: ['C'] })) }] };
const songs = [row(1, 'First', null, { chord_chart: chart, lyrics: null }), row(2, 'Second', 'D', { start_cue: { how: 'chord', first: 'C' } })];

const live = (over: Partial<StageLiveControls> = {}) =>
  ({ index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true, isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), v2: true, ...over }) as unknown as StageLiveControls;
const regia = {
  available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(), readiness: { withAudio: 0, ready: 0, missing: 0, noAudio: 2 }, downloading: null, cached: new Set(), audio: {}, failed: [],
  retry: vi.fn(), nextPlayable: null, checking: false, error: null, output: null, outputWarning: null, status: 'ready', positionMs: 0, durationMs: null, loadedId: null, nextIndex: 1, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null,
} as unknown as StageRegia;
const words = (el: Element) => el.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const stage = (over: { songs?: StageSong[]; live?: StageLiveControls; regia?: StageRegia } = {}) =>
  render(<StageMode kind="gig" title="Friday at the Bowery" dateLabel="Fri" date="2027-01-08" steps={[]} songs={over.songs ?? songs} live={over.live ?? live()} regia={over.regia} onClose={vi.fn()} />);

describe('the stage manager’s full screen: a song cued, not the band’s yet', () => {
  const cued = () => {
    localStorage.setItem('bw-regia-full-v1', '1');
    stage({ regia });
    fireEvent.keyDown(window, { key: 'PageDown' });
    const pane = document.querySelector('[data-regia-song]')!;
    return { song: words(pane), head: words(document.querySelector('[data-regia-full]')!.querySelector('[data-v2-title-row], [data-v2-strip]')!) };
  };

  it('its chords are in the key this setlist plays it in, as its name says', () => {
    const { song, head } = cued();
    expect(head).toMatch(/D \+2/);
    expect(song).toMatch(/\bD\b.*Paper boats on the.*\bG\b.*river/);
  });

  it('and in my key when I moved it, name and chords', () => {
    localStorage.setItem(myKeyOf('s2'), '2');
    const { song, head } = cued();
    expect(head).toMatch(/My key E \+4/);
    expect(song).toMatch(/\bE\b.*Paper boats on the.*\bA\b.*river/);
  });
});

describe('the chord the next song starts on', () => {
  // 8 bars at 120, 4/4: the last 8 bars from the first one on.
  const playing = () => live({ playhead: { state: startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: nowMs() - 2_100 }), mine: true, offset: 0, set: vi.fn(), clientId: 'me' } } as never);
  const own = [songs[0], row(2, 'Second', 'D', { start_cue: { how: 'chord', first: 'G' } }, { start_cue: { first: 'C' } })];
  const places: [string, () => [number, number], string][] = [
    ['the Up next card (a phone)', () => [390, 844], '[data-up-next]'],
    ['the top deck (a tablet upright)', () => [1024, 1366], '[data-v2-top-deck] [data-v2-cue]'],
    ['the rail (a wide screen)', () => [1366, 1024], '[data-v2-rail]'],
  ];
  const cueAt = (at: string, list: StageSong[]) => {
    stage({ songs: list, live: playing() });
    const said = words(document.querySelector(at)!);
    cleanup();
    return said;
  };

  it.each(places)('%s: in this setlist’s key, the song’s cue and the setlist’s own', (_name, at, where) => {
    localStorage.setItem('bw-follow-tempo', '1');
    size(...at());
    expect(cueAt(where, songs)).toMatch(/a chord · on D\b/);
    // Kept as written (1.1.0 had one key for a song): it follows whatever key the setlist gets later.
    expect(cueAt(where, own)).toMatch(/a chord · on D\b/);
    localStorage.setItem(myKeyOf('s2'), '2');
    expect(cueAt(where, songs)).toMatch(/a chord · on E \(My key\)/);
  });
});
