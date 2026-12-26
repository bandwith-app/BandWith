import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetQuietLive } from '@/lib/quietLive';
import type { StageRegia } from '@/app/components/event/useStageRegia';

// What the stage manager's card and full screen say: whole on every screen, the reason one tap away,
// and one button in lime at a time.

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const was = [window.innerWidth, window.innerHeight];
const wasMedia = window.matchMedia;
/** The screen, for the media queries too. */
const screenOf = (w: number, h: number) => {
  Object.assign(window, { innerWidth: w, innerHeight: h });
  const holds = (part: string) =>
    [...part.matchAll(/\((max|min)-(width|height):\s*([\d.]+)px\)/g)].every(([, m, d, n]) => (m === 'max' ? (d === 'width' ? w : h) <= +n : (d === 'width' ? w : h) >= +n)) && /\(m(ax|in)-/.test(part);
  window.matchMedia = ((q: string) => ({ media: q, matches: q.split(',').some(holds), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  localStorage.setItem('bw-regia-full-v1', '0');
  __resetQuietLive();
});
afterEach(() => {
  cleanup();
  Object.assign(window, { innerWidth: was[0], innerHeight: was[1] });
  window.matchMedia = wasMedia;
  localStorage.clear();
});

const file = (n: number) => `sb://song-files/b/audio/${n}.mp3`;
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', bpm: 104, audio: file(1), lyrics: '[Verse]\n[A]Lights on the [D]harbor' },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', bpm: 90, audio: file(2), lyrics: 'Low tide, slow ride' },
  { id: 'r3', songId: 's3', title: 'Coney Island Nights', bpm: 120, lyrics: 'Boardwalk in the rain' },
];
const FULL = 'The sound is coming from this device’s speaker. Plug in the cable to the mixer.';
const SHORT = 'Sound from this device. Plug in the mixer.';

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true, isLeader: true, canReorder: true,
  move: vi.fn(), saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(), ...over,
});
const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
    readiness: { withAudio: 2, ready: 2, missing: 0, noAudio: 1 }, downloading: null, cached: new Set(),
    audio: { [file(1)]: { state: 'ready' }, [file(2)]: { state: 'ready' } }, failed: [], retry: vi.fn(), nextPlayable: 1, checking: false,
    error: null, dismissError: vi.fn(), tryAgain: vi.fn(), previous: null, previousHeld: false, output: null, outputWarning: null, status: 'ready',
    positionMs: 0, durationMs: null, loadedId: null, nextIndex: 1, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null, leadAsk: null, cancelLeadAsk: vi.fn(),
    ...over,
  }) as unknown as StageRegia;
const stage = (r: StageRegia, l = live()) => <StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={l} regia={r} accentColor="#D5FB46" onClose={vi.fn()} />;
const card = () => screen.getByRole('region', { name: 'Stage manager' });
const failedSecond = { audio: { [file(1)]: { state: 'ready' }, [file(2)]: { state: 'failed', reason: 'link' } }, failed: [{ title: 'Low Tide in Red Hook', reason: 'link' }] } as Partial<StageRegia>;

describe('a warning of the stage manager is whole', () => {
  it.each([[390, 844], [466, 678], [844, 390]])('%i × %i: short words, the whole sentence one tap away', (w, h) => {
    screenOf(w, h);
    render(stage(regia({ outputWarning: 'speaker' })));
    expect(within(card()).getByRole('alert')).toHaveTextContent(SHORT);
    expect(card()).not.toHaveTextContent(FULL);
    fireEvent.click(within(card()).getByRole('button', { name: SHORT }));
    const sheet = screen.getByRole('dialog', { name: 'Stage manager' });
    expect(sheet).toHaveTextContent(FULL);
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    expect(screen.queryByRole('dialog', { name: 'Stage manager' })).toBeNull();
  });

  // It was cut by the height left to it: 28 px on an iPad mini in landscape.
  it.each([[1133, 744], [1024, 768], [1180, 820], [1194, 834], [834, 1194]])('%i × %i: the sentence itself, nothing cuts it or scrolls', (w, h) => {
    screenOf(w, h);
    render(stage(regia({ outputWarning: 'speaker' })));
    const said = within(card()).getByRole('alert');
    expect(said).toHaveTextContent(FULL);
    for (let el: HTMLElement | null = said; el && el !== card().parentElement; el = el.parentElement) expect(el.className).not.toMatch(/truncate|max-h-|overflow-y-auto|line-clamp/);
  });

  it('two things to say on a short phone: one line, both in the sheet', () => {
    screenOf(466, 678);
    const r = regia({ outputWarning: 'speaker', loadedId: 'r1', status: 'error', error: { kind: 'load', title: 'Harbor Lights', reason: 'slow' } });
    render(stage(r));
    const says = within(screen.getByTestId('regia-messages')).getAllByRole('alert');
    expect(says).toHaveLength(1);
    // What was just asked for comes first.
    expect(says[0]).toHaveTextContent('“Harbor Lights” can’t be played.');
    expect(says[0]).not.toHaveTextContent('may be too weak');
    fireEvent.click(within(says[0]).getByRole('button'));
    const sheet = screen.getByRole('dialog', { name: 'Stage manager' });
    expect(sheet).toHaveTextContent('The recording isn’t loading. The connection may be too weak.');
    expect(sheet).toHaveTextContent(FULL);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    expect(r.tryAgain).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'Stage manager' })).toBeNull();
  });

  it('a message is never in lime: lime is what to press', () => {
    screenOf(1194, 834);
    render(stage(regia({ outputWarning: 'speaker' })));
    const said = within(card()).getByRole('alert');
    for (const el of [said, ...said.querySelectorAll<HTMLElement>('*')]) if (el.tagName !== 'svg') expect(el.style.backgroundColor).toBe('');
  });

  it('full screen, a phone in landscape: one short line with the song, both messages behind it', () => {
    localStorage.removeItem('bw-regia-full-v1');
    screenOf(844, 390);
    render(stage(regia({ outputWarning: 'speaker', loadedId: 'r1', status: 'error', error: { kind: 'load', title: 'Harbor Lights', reason: 'offline' } })));
    const full = screen.getByRole('dialog', { name: 'Stage manager' });
    const song = within(full).getByRole('region', { name: 'Song' });
    expect(within(song).getAllByRole('alert')).toHaveLength(1);
    fireEvent.click(within(within(song).getByRole('alert')).getByRole('button'));
    const sheet = screen.getAllByRole('dialog', { name: 'Stage manager' }).slice(-1)[0];
    expect(sheet).not.toBe(full);
    expect(sheet).toHaveTextContent('“Harbor Lights” can’t be played.');
    expect(sheet).toHaveTextContent(FULL);
  });
});

describe('the step to silence the device, on a small screen', () => {
  const ASK = 'Turn on Do Not Disturb on this computer';
  const row = () => document.querySelector('[data-quiet-live]');

  it('is among the card’s messages, not a row that takes a song’s place; in the sheet with its own button', () => {
    screenOf(466, 678);
    render(stage(regia()));
    expect(row()).toBeNull();
    fireEvent.click(within(card()).getByRole('button', { name: ASK }));
    const sheet = screen.getByRole('dialog', { name: 'Stage manager' });
    // Closed for good: nothing is left to say, and the sheet goes with it.
    fireEvent.click(within(sheet.querySelector<HTMLElement>('[data-quiet-live]')!).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Stage manager' })).toBeNull();
    expect(card()).not.toHaveTextContent(ASK);
  });

  it('comes after a warning, one line at a time on a short phone', () => {
    screenOf(466, 678);
    render(stage(regia({ outputWarning: 'speaker' })));
    expect(card()).not.toHaveTextContent(ASK);
    fireEvent.click(within(card()).getByRole('button', { name: SHORT }));
    expect(screen.getByRole('dialog', { name: 'Stage manager' })).toHaveTextContent(ASK);
  });

  it('a tablet has the room: its row, as without the stage manager', () => {
    screenOf(1194, 834);
    render(stage(regia({ outputWarning: 'speaker' })));
    expect(row()).toHaveTextContent(ASK);
    expect(card()).not.toHaveTextContent(ASK);
  });

  it('a song starts and it goes: its room stays until the next song, so the setlist doesn’t move', () => {
    screenOf(466, 678);
    const had = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get() { return (this as HTMLElement).querySelectorAll('[data-regia-says]').length * 28; } });
    try {
      const view = render(stage(regia()));
      const area = () => screen.queryByTestId('regia-messages');
      expect(area()!.style.minHeight).toBe('');
      view.rerender(stage(regia({ status: 'playing', loadedId: 'r1' })));
      expect(area()).toHaveTextContent('');
      expect(area()!.style.minHeight).toBe('28px');
      view.rerender(stage(regia({ status: 'playing', loadedId: 'r2' }), live({ index: 1 })));
      expect(area()).toBeNull();
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', had);
    }
  });
});

describe('a song that can’t play here says why', () => {
  it.each([[466, 678], [1194, 834]])('%i × %i: its warning mark opens the reason, with Try again', (w, h) => {
    screenOf(w, h);
    const r = regia(failedSecond);
    render(stage(r));
    fireEvent.click(screen.getByRole('button', { name: 'Why “Low Tide in Red Hook” can’t be played' }));
    expect(r.play).not.toHaveBeenCalled();
    const sheet = screen.getByRole('dialog', { name: '1 song can’t be downloaded' });
    expect(sheet).toHaveTextContent('Low Tide in Red Hook');
    expect(sheet).toHaveTextContent('Anyone with the link');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    expect(r.retry).toHaveBeenCalledOnce();
  });

  it('its file is on this device all the same: it plays', () => {
    const r = regia({ ...failedSecond, cached: new Set([file(2)]) });
    render(stage(r));
    expect(screen.queryByRole('button', { name: /^Why/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Play Low Tide in Red Hook/ }));
    expect(r.play).toHaveBeenCalledWith(1);
  });

  it('in the full screen too', () => {
    localStorage.removeItem('bw-regia-full-v1');
    screenOf(1194, 834);
    const r = regia(failedSecond);
    render(stage(r));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Stage manager' })).getByRole('button', { name: 'Why “Low Tide in Red Hook” can’t be played' }));
    expect(screen.getByRole('dialog', { name: '1 song can’t be downloaded' })).toHaveTextContent('Low Tide in Red Hook');
    expect(r.play).not.toHaveBeenCalled();
  });
});

const LIME = 'rgb(213, 251, 70)';
describe('Live v2: one button in lime at a time', () => {
  const v2 = () => {
    const state = { state: null, mine: true, offset: 0, set: vi.fn(), clientId: 'leader-phone' };
    return live({ v2: true, followMode: 'following', stayHere: vi.fn(), click: { state: null, mine: false, offset: 0, setOn: vi.fn() }, countIn: state, playhead: state } as unknown as Partial<StageLiveControls>);
  };
  const inLime = () =>
    screen.getAllByRole('button').filter((b) => !b.closest('[aria-current]') && b.style.backgroundColor === LIME || /(^| )bg-accent( |$)/.test(b.className)).map((b) => b.getAttribute('aria-label') ?? b.textContent);
  const transport = () => document.querySelector<HTMLElement>('[data-state]')!;

  it.each([[390, 844], [466, 678], [834, 1194], [1194, 834]])('%i × %i: the track’s Play; the band’s count is calm and says what it does', (w, h) => {
    screenOf(w, h);
    render(stage(regia(), v2()));
    if (!screen.queryByRole('region', { name: 'Stage manager' })) return;
    expect(inLime()).toEqual(['Play']);
    expect(transport()).toHaveAccessibleName('Count in the band');
    expect(transport()).toHaveTextContent(/^Count in/);
  });

  it('no track to play here: the band’s Play is the one in lime', () => {
    screenOf(1194, 834);
    render(stage(regia({ nextPlayable: null }), { ...v2(), index: 2 }));
    expect(inLime()).toEqual(['Play: count in the band, then the song starts']);
  });

  it('leading with no stage manager here: Play in lime, as always', () => {
    screenOf(1194, 834);
    render(stage(regia({ on: false }), v2()));
    expect(inLime()).toEqual(['Play: count in the band, then the song starts']);
  });
});
