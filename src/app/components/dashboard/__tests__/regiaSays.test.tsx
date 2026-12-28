import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { RegiaPinned } from '../StageRegia';
import { StageRegiaFull, type StageRegiaFullProps } from '../StageRegiaFull';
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
/** A message, with how many more are behind it. */
const starts = (words: string) => new RegExp(`^${words.replace(/[.“”]/g, '\\$&')}`);

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true, isLeader: true, canReorder: true,
  move: vi.fn(), saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(), ...over,
});
const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
    readiness: { withAudio: 2, ready: 2, missing: 0, noAudio: 1 }, downloading: null, cached: new Set(),
    audio: { [file(1)]: { state: 'ready' }, [file(2)]: { state: 'ready' } }, failed: [], retry: vi.fn(), nextPlayable: 1, checking: false,
    error: null, tryAgain: vi.fn(), previous: null, previousHeld: false, output: null, outputWarning: null, status: 'ready',
    positionMs: 0, durationMs: null, loadedId: null, nextIndex: 1, play: vi.fn(), toggle: vi.fn(), pause: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null, leadAsk: null, cancelLeadAsk: vi.fn(),
    ...over,
  }) as unknown as StageRegia;
const stage = (r: StageRegia, l = live()) => <StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={l} regia={r} accentColor="#D5FB46" onClose={vi.fn()} />;
const card = () => screen.getByRole('region', { name: 'Stage manager' });
/** The one bar at the bottom, here and full screen. */
const bar = () => document.querySelector<HTMLElement>('.bw-regia-dock')!;
const failedSecond = { audio: { [file(1)]: { state: 'ready' }, [file(2)]: { state: 'failed', reason: 'link' } }, failed: [{ title: 'Low Tide in Red Hook', reason: 'link' }] } as Partial<StageRegia>;

describe('a warning of the stage manager is whole', () => {
  it.each([[390, 844], [466, 678], [844, 390]])('%i × %i: short words, the whole sentence one tap away', (w, h) => {
    screenOf(w, h);
    render(stage(regia({ outputWarning: 'speaker' })));
    expect(within(card()).getByRole('alert')).toHaveTextContent(SHORT);
    expect(card()).not.toHaveTextContent(FULL);
    fireEvent.click(within(card()).getByRole('button', { name: starts(SHORT) }));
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

  // Review of Dec 27: its Try again moved the band to the song Play had been asked for, and started it.
  it('a phone, full screen: the sheet of a cued song that failed asks for its file, never for the other song', () => {
    screenOf(390, 844);
    localStorage.setItem('bw-regia-full-v1', '1');
    const r = regia({ ...failedSecond, loadedId: 'r1', status: 'error', error: { kind: 'load', title: 'Harbor Lights', reason: 'slow' } });
    render(stage(r));
    const root = document.querySelector<HTMLElement>('[data-regia-full]')!;
    fireEvent.click(within(root).getByRole('button', { name: 'Next song' }));
    fireEvent.click(within(root).getByRole('button', { name: starts('“Low Tide in Red Hook” can’t be played.') }));
    const sheet = screen.getAllByRole('dialog', { name: 'Stage manager' }).pop()!;
    expect(sheet).toHaveTextContent('“Low Tide in Red Hook” can’t be played.');
    expect(sheet).not.toHaveTextContent('Harbor Lights');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Try again' }));
    expect(r.tryAgain).not.toHaveBeenCalled();
    expect(r.retry).toHaveBeenCalledOnce();
  });

  // Dec 27, the Duo as a laptop: the stage manager's full screen lay over the sheet, and its Close couldn't be tapped.
  it.each([['the card in Live', '0'], ['full screen', '1']])('%s: the sheet is on the page itself, over every screen of the stage', (_, full) => {
    screenOf(390, 844);
    localStorage.setItem('bw-regia-full-v1', full);
    render(stage(regia({ outputWarning: 'speaker' })));
    fireEvent.click(screen.getAllByRole('button', { name: starts(SHORT) }).pop()!);
    const sheet = screen.getAllByRole('dialog', { name: 'Stage manager' }).pop()!;
    expect(sheet).toHaveTextContent(FULL);
    expect(sheet.parentElement).toBe(document.body);
    expect(sheet.querySelector('.bw-stage-sheet-head')).toContainElement(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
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

  // The setlist changed an hour ago: that hid "Sound from this device" while a track sounded into the room.
  it.each([[375, 667], [844, 390], [466, 678]])('%i × %i: while a track plays, where it sounds comes first, and how many more there are', (w, h) => {
    screenOf(w, h);
    render(stage(regia({ outputWarning: 'speaker', status: 'playing', loadedId: 'r1', error: { kind: 'changed' } })));
    const says = () => within(screen.getByTestId('regia-messages')).getAllByRole('alert');
    expect(says()[0]).toHaveTextContent(SHORT);
    if (h < 700 && says().length === 1) expect(says()[0]).toHaveTextContent('+1');
    expect(within(says().slice(-1)[0]).queryByText('+0')).toBeNull();
    fireEvent.click(within(says()[0]).getByRole('button'));
    const sheet = screen.getByRole('dialog', { name: 'Stage manager' });
    expect(Array.from(sheet.querySelectorAll('li')).map((li) => li.textContent).slice(0, 2)).toEqual([FULL, 'The setlist changed meanwhile. Pick the song again.']);
  });

  it('nothing plays: the song that can’t comes first, then the output, then the pick not added', () => {
    screenOf(466, 678);
    render(stage(regia({ ...failedSecond, outputWarning: 'speaker', loadedId: 'r2', error: { kind: 'insert' } })));
    fireEvent.click(within(screen.getByTestId('regia-messages')).getAllByRole('button')[0]);
    const lines = Array.from(screen.getByRole('dialog', { name: 'Stage manager' }).querySelectorAll('li')).map((li) => li.textContent);
    expect(lines[0]).toMatch(/^“Low Tide in Red Hook” can’t be played\./);
    expect(lines.slice(1, 3)).toEqual([FULL, 'The song couldn’t be added to the setlist.']);
  });

  it.each([[375, 667], [844, 390]])('%i × %i: before Play, the output goes before a pick not added', (w, h) => {
    screenOf(w, h);
    render(stage(regia({ outputWarning: 'speaker', error: { kind: 'changed' } })));
    expect(within(card()).getByRole('alert')).toHaveTextContent(SHORT);
  });

  it('full screen, before Play: the song on screen whose link has failed is said first, then the output; nothing once its file is on the device or it plays', () => {
    localStorage.removeItem('bw-regia-full-v1');
    screenOf(844, 390);
    const broken = { audio: { [file(1)]: { state: 'failed', reason: 'link' }, [file(2)]: { state: 'ready' } }, outputWarning: 'speaker' } as Partial<StageRegia>;
    const said = () => within(within(screen.getByRole('dialog', { name: 'Stage manager' })).getByRole('region', { name: 'Song' })).getByRole('alert');
    const { rerender } = render(stage(regia(broken)));
    expect(said()).toHaveTextContent('“Harbor Lights” can’t be played.');
    rerender(stage(regia({ ...broken, cached: new Set([file(1)]) })));
    expect(said()).toHaveTextContent(SHORT);
    rerender(stage(regia({ ...broken, loadedId: 'r1', status: 'playing' })));
    expect(said()).not.toHaveTextContent('can’t be played');
    rerender(stage(regia(broken)));
    fireEvent.click(within(said()).getByRole('button'));
    const sheet = screen.getAllByRole('dialog', { name: 'Stage manager' }).slice(-1)[0];
    expect([...sheet.querySelectorAll('li')].map((li) => li.textContent).slice(0, 2)).toEqual([expect.stringMatching(/^“Harbor Lights” can’t be played\./), FULL]);
  });

  it('full screen, a phone in landscape: before Play too', () => {
    localStorage.removeItem('bw-regia-full-v1');
    screenOf(844, 390);
    render(stage(regia({ outputWarning: 'speaker', error: { kind: 'changed' } })));
    const song = within(screen.getByRole('dialog', { name: 'Stage manager' })).getByRole('region', { name: 'Song' });
    expect(within(song).getByRole('alert')).toHaveTextContent(SHORT);
  });

  it('full screen, a phone in landscape: the output first while a track plays', () => {
    localStorage.removeItem('bw-regia-full-v1');
    screenOf(844, 390);
    render(stage(regia({ outputWarning: 'speaker', loadedId: 'r1', status: 'playing', error: { kind: 'changed' } })));
    const song = within(screen.getByRole('dialog', { name: 'Stage manager' })).getByRole('region', { name: 'Song' });
    expect(within(song).getByRole('alert')).toHaveTextContent(SHORT);
    expect(within(song).getByRole('alert')).toHaveTextContent('+1');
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

describe('a phone on its side', () => {
  // The Duo closed: tabs, "Leading" and Skip took two lines, and the second song's Play was cut.
  it.each([[844, 390], [678, 466]])('%i × %i: "Leading" is under the gig’s name; the tabs and Skip share one line', (w, h) => {
    screenOf(w, h);
    render(stage(regia()));
    const status = screen.getAllByRole('status').find((s) => s.textContent === 'Leading')!;
    expect(status.closest('[data-bw-clock-row]')).not.toBeNull();
    const line = screen.getByRole('button', { name: 'Skip a song' }).parentElement!.parentElement!;
    expect(line).toContainElement(screen.getByRole('tablist', { name: 'Setlist' }));
    expect(line).not.toContainElement(status);
    expect(line).not.toHaveClass('flex-wrap');
  });

  it('sideways the setlist runs to the edge of the screen; upright the controls are under it', () => {
    screenOf(844, 390);
    const view = render(stage(regia()));
    expect(document.querySelectorAll('.bw-list-to-edge')).toHaveLength(1);
    view.unmount();
    screenOf(466, 678);
    render(stage(regia()));
    expect(document.querySelector('.bw-list-to-edge')).toBeNull();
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

  it('the previous recording waits for a tap: the step is still there, over its row', () => {
    screenOf(466, 678);
    render(stage(regia({ previous: 'offline', previousHeld: true, loadedId: 'r1', output: { kind: 'usb', name: 'USB-C' } } as unknown as Partial<StageRegia>)));
    expect(screen.getByTestId('regia-messages')).toHaveTextContent(ASK);
    expect(within(card()).getByText('Previous recording')).toBeInTheDocument();
  });

  it('comes after a warning, one line at a time on a short phone', () => {
    screenOf(466, 678);
    render(stage(regia({ outputWarning: 'speaker' })));
    expect(card()).not.toHaveTextContent(ASK);
    fireEvent.click(within(card()).getByRole('button', { name: starts(SHORT) }));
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

describe('a call takes the sound while a song plays', () => {
  const silent = (over: Partial<StageRegia> = {}) => regia({ status: 'playing', silenced: true, loadedId: 'r1', positionMs: 20_000, durationMs: 180_000, ...over } as Partial<StageRegia>);

  it('the card says it in the title’s place, and the bar’s one lime button brings the track back', () => {
    screenOf(466, 678);
    const r = silent();
    render(stage(r));
    expect(within(card()).getByRole('alert')).toHaveTextContent('No sound here. The song goes on.');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Back in sync' }));
    expect(r.toggle).toHaveBeenCalledTimes(1);
  });

  it.each([[320, 568], [466, 678], [1194, 834]])('%i × %i: the band still plays, so Pause and Stop are both beside it', (w, h) => {
    screenOf(w, h);
    const r = silent();
    render(stage(r));
    const pause = within(bar()).getByRole('button', { name: 'Pause' });
    expect(pause).toBeEnabled();
    expect(within(bar()).getByRole('button', { name: /^Stop/ })).toBeEnabled();
    fireEvent.click(pause);
    expect(r.pause).toHaveBeenCalledTimes(1);
    expect(r.toggle).not.toHaveBeenCalled();
  });

  it('its name and what it says are never cut: on a phone Turn off is its icon, still said in words', () => {
    screenOf(320, 568);
    render(stage(silent()));
    const off = within(card()).getByRole('button', { name: 'Turn off · Hold to turn off' });
    expect(off.querySelector('svg')).toBeTruthy();
    expect(within(off).getByText('Hold to turn off').className).toContain(':sr-only');
    for (const words of [within(card()).getByText('Stage manager'), within(card()).getByRole('status')]) expect(words.className).not.toMatch(/truncate/);
  });

  it('the bar pinned over the song: what is wrong is whole, and the button that mends it is the bar’s', () => {
    const r = silent();
    render(<RegiaPinned regia={r} title="Harbor Lights" onShowCard={vi.fn()} accent="#D5FB46" />);
    const said = screen.getByRole('alert');
    expect(said).toHaveTextContent('No sound here. The song goes on.');
    expect(said.className).not.toMatch(/truncate/);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Stage manager']);
  });

  it('what it says is true for a weak signal too, and nothing is sure to be a call', () => {
    screenOf(1194, 834);
    render(stage(silent()));
    const says = within(card()).getByRole('alert').textContent!;
    expect(says).toContain('No sound here');
    expect(says).toMatch(/maybe.*weak signal/i);
  });

  it('its messages stay as they are: nothing under the card moves', () => {
    screenOf(466, 678);
    const view = render(stage(silent({ silenced: false } as Partial<StageRegia>)));
    const was = document.querySelectorAll('[data-regia-says]').length;
    view.rerender(stage(silent()));
    expect(document.querySelectorAll('[data-regia-says]')).toHaveLength(was);
  });

  it('its full screen on a phone in landscape: silent comes before where the sound went', () => {
    localStorage.removeItem('bw-regia-full-v1');
    screenOf(844, 390);
    render(stage(silent({ outputWarning: 'speaker' })));
    const song = within(screen.getAllByRole('dialog', { name: 'Stage manager' }).slice(-1)[0]).getByRole('region', { name: 'Song' });
    expect(within(song).getByRole('alert')).toHaveTextContent('No sound here. The song goes on.');
  });

  it('its full screen too: said over the controls, the big button brings it back, Stop is still there', () => {
    localStorage.setItem('bw-regia-full-v1', '1');
    const r = silent();
    render(stage(r));
    const full = screen.getAllByRole('dialog', { name: 'Stage manager' }).slice(-1)[0];
    expect(full).toHaveTextContent(/No sound here|went silent/);
    expect(within(full).queryByText('Playing in sync')).toBeNull();
    fireEvent.click(within(full).getByRole('button', { name: 'Back in sync' }));
    expect(r.toggle).toHaveBeenCalledTimes(1);
    expect(within(full).getByRole('button', { name: /^Stop/ })).toBeEnabled();
    fireEvent.click(within(full).getByRole('button', { name: 'Pause' }));
    expect(r.pause).toHaveBeenCalledTimes(1);
  });
});

describe('a second tap never pauses or stops the band', () => {
  const at = (over: object = {}) => regia({ status: 'playing', silenced: false, loadedId: 'r1', positionMs: 20_000, durationMs: 180_000, ...over } as Partial<StageRegia>);
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  // (A finger's: a click with no press behind it is a screen reader's.)
  const tapAt = (el: Element) => fireEvent.click(el, { detail: 1 });
  /** Its main button, and the first one: the song before, or Pause while the sound is away. */
  const main = () => bar().querySelector('[data-state]')!;
  const first = () => bar().querySelector('button')!;

  it('in Live: Back in sync, and in its place only what happened, for a moment; then Pause', () => {
    screenOf(466, 678);
    const view = render(stage(at({ silenced: true })));
    tapAt(main());
    const after = at();
    view.rerender(stage(after));
    expect(main()).toHaveTextContent('In sync');
    expect(main().tagName).toBe('SPAN');
    // Pause hasn't moved.
    expect(first()).toHaveAccessibleName('Pause');
    wait(2_100);
    expect(main()).toHaveAccessibleName('Pause the song for everyone');
    tapAt(main());
    expect(after.toggle).not.toHaveBeenCalled();
    wait(500);
    tapAt(main());
    expect(after.toggle).toHaveBeenCalledTimes(1);
  });

  it('silence comes by itself under a finger going for the song before: not a Pause', () => {
    screenOf(466, 678);
    const view = render(stage(at(), live({ index: 1 })));
    expect(first()).toHaveAccessibleName('Previous song');
    const r = at({ silenced: true });
    view.rerender(stage(r, live({ index: 1 })));
    tapAt(first());
    expect(r.pause).not.toHaveBeenCalled();
    wait(500);
    tapAt(first());
    expect(r.pause).toHaveBeenCalledTimes(1);
  });

  const noFollow = { available: false, active: false, chords: false, ctx: null, canFollow: false, paused: false, store: { subscribe: () => () => {}, get: () => null } } as unknown as StageRegiaFullProps['follow'];
  const plain: StageRegiaFullProps['options'] = { size: { value: 24, min: false, max: false, step: vi.fn() }, connection: { internet: true, bluetooth: false } };
  const gig = (r: StageRegia, sync: StageRegiaFullProps['sync']) => (
    <StageRegiaFull regia={r} songs={songs} current={0} place={null} offline={null} viewOf={() => 'lyrics'} onView={vi.fn()} bigAvailable={false} big={false} onBig={vi.fn()} renderSong={() => null} canAddSongs={false} onAddSong={vi.fn()} onExit={vi.fn()} accent="#D5FB46" sync={sync} follow={noFollow} options={plain} />
  );

  it('full screen at a gig: Stop for everyone never takes the place of Back in sync under the finger', () => {
    screenOf(466, 678);
    const sync = { play: vi.fn(() => true), stop: vi.fn(), songId: 'r1' };
    const view = render(gig(at({ silenced: true }), sync));
    tapAt(within(bar()).getByRole('button', { name: 'Back in sync' }));
    view.rerender(gig(at(), sync));
    expect(bar()).toHaveTextContent('In sync');
    bar().querySelectorAll('button').forEach(tapAt);
    wait(600);
    // Later too, for as long as a finger may still be there: Stop is where it was, and held.
    const stop = () => within(bar()).getByRole('button', { name: 'Stop · Hold to stop' });
    expect(sync.stop).not.toHaveBeenCalled();
    wait(1_500);
    expect(bar()).toHaveTextContent('Playing');
    bar().querySelectorAll('button').forEach(tapAt);
    expect(sync.stop).not.toHaveBeenCalled();
    fireEvent.pointerDown(stop());
    fireEvent.pointerUp(stop());
    expect(stop().querySelector('[data-told]')).toHaveTextContent(/^Hold to stop$/);
    fireEvent.pointerDown(stop());
    wait(800);
    expect(sync.stop).toHaveBeenCalledTimes(1);
  });

  it('full screen at a gig: a double tap on Play in sync doesn’t stop it', () => {
    screenOf(466, 678);
    const sync = { play: vi.fn(() => true), stop: vi.fn(), songId: null as string | null };
    const view = render(gig(at({ status: 'ready', loadedId: null }), sync));
    tapAt(within(bar()).getByRole('button', { name: /^Play in sync/ }));
    expect(sync.play).toHaveBeenCalledTimes(1);
    view.rerender(gig(at(), { ...sync, songId: 'r1' }));
    // In its place there is nothing to press.
    expect(main().tagName).toBe('SPAN');
    bar().querySelectorAll('button').forEach(tapAt);
    expect(sync.stop).not.toHaveBeenCalled();
  });

  it('full screen, rehearsals: silence comes under a finger going for the song before: not a Pause', () => {
    screenOf(466, 678);
    const sync = { play: vi.fn(() => true), stop: vi.fn(), songId: 'r1', pause: vi.fn() };
    const view = render(gig(at(), sync));
    view.rerender(gig(at({ silenced: true }), sync));
    const pause = within(bar()).getByRole('button', { name: 'Pause' });
    tapAt(pause);
    expect(sync.pause).not.toHaveBeenCalled();
    wait(500);
    tapAt(pause);
    expect(sync.pause).toHaveBeenCalledTimes(1);
  });

  it('the signal is too weak: it says so, and the button waits', () => {
    screenOf(466, 678);
    const r = at({ silenced: true, comeback: 'weak' });
    render(stage(r));
    expect(within(card()).getByRole('alert')).toHaveTextContent('Signal too weak for the track.');
    expect(within(bar()).getByRole('button', { name: 'Back in sync' })).toBeDisabled();
    expect(within(bar()).getByRole('button', { name: 'Pause' })).toBeEnabled();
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
    render(stage(r, live({ index: 1 })));
    expect(screen.queryByRole('button', { name: /^Why/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Play in sync/ }));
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

  // Two Plays at once, the card's and the bar's (Dec 27).
  it.each([[390, 844], [466, 678], [834, 1194], [1194, 834]])('%i × %i: with the stage manager on, the one Play in lime is the bar’s, and it sends everyone', (w, h) => {
    screenOf(w, h);
    const l = v2();
    render(stage(regia(), l));
    expect(inLime()).toEqual(['Play in sync']);
    expect(transport()).toHaveTextContent(/^Play in sync$/);
    fireEvent.click(transport());
    expect(l.countIn!.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
  });

  // "Play next" in lime took everyone past the song they were about to play.
  it.each([
    ['no audio', { nextPlayable: 0 }, 2],
    ['a dead link', { ...failedSecond, nextPlayable: 0 }, 1],
  ] as const)('the song shown can’t play here (%s): Play is still that song’s, for the band to play it live', (_, over, index) => {
    screenOf(1194, 834);
    const l = { ...v2(), index };
    render(stage(regia(over as Partial<StageRegia>), l));
    expect(inLime()).toEqual(['Play in sync']);
    fireEvent.click(transport());
    expect(l.countIn!.set).toHaveBeenCalledWith(expect.objectContaining({ songId: songs[index].id }));
  });

  it('a track ended: the next one is what to press', () => {
    screenOf(1194, 834);
    const l = v2();
    render(stage(regia({ status: 'ended', loadedId: 'r1', nextIndex: 1 }), l));
    expect(inLime()).toEqual(['Play in sync · Everyone jumps to 02 · Low Tide in Red Hook']);
    expect(transport()).toHaveTextContent('Next: Low Tide in Red Hook');
    fireEvent.click(transport());
    expect(l.select).toHaveBeenCalledWith(1);
  });

  it('away from the band (another one leads, I look at a song): Follow, and Stop still in reach', () => {
    screenOf(1194, 834);
    render(stage(regia({ status: 'playing', loadedId: 'r1' }), { ...v2(), isLeader: false, following: false, followMode: 'own' }));
    expect(transport()).toHaveAccessibleName('Follow the leader again');
    expect(screen.getByRole('button', { name: 'Stop · Hold to stop' })).toBeEnabled();
  });

  it('leading with no stage manager here: Play in lime, as always', () => {
    screenOf(1194, 834);
    render(stage(regia({ on: false }), v2()));
    expect(inLime()).toEqual(['Play: count in the band, then the song starts']);
  });
});
