import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

const size = vi.hoisted(() => ({ scale: 1 }));
vi.mock('@/lib/textScale', async (real) => ({ ...(await real<object>()), useTextScale: () => size.scale }));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';

/**
 * One system (ASPETTO 11): Live and the stage manager's own screen are the same stage, one that moves the band and one
 * that cues. The same row, the same title, the same bar in the same order, on every screen; no size or button of its own.
 */
const FS = 'node:fs';
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', artist: 'Nora Whitfield', key: 'A', bpm: 104, duration: '4:10', audio: 'a1', lyrics: '[A]Lights on the [D]harbor' },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', artist: 'The Piers', key: 'D', bpm: 90, audio: 'a2', lyrics: 'Low tide, slow ride' },
  { id: 'r3', songId: 's3', title: 'Coney Island Nights', artist: 'Boardwalk Five', key: 'E', bpm: 120, audio: 'a3', lyrics: 'Boardwalk in the rain' },
];
const link = { state: null, mine: true, offset: 0, set: vi.fn(), clientId: 'me' };
const live = {
  index: 1, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true, isLeader: true, canReorder: true, move: vi.fn(),
  saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(), v2: true, followMode: 'following', stayHere: vi.fn(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() }, countIn: link, playhead: link,
} as unknown as StageLiveControls;
const regia = {
  available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(), readiness: { withAudio: 3, ready: 3, missing: 0, noAudio: 0 },
  downloading: null, cached: new Set(['a1', 'a2', 'a3']), audio: {}, failed: [], retry: vi.fn(), nextPlayable: 2, checking: false, error: null, output: null, outputWarning: null,
  status: 'ready', positionMs: 0, durationMs: null, loadedId: null, nextIndex: 2, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null,
} as unknown as StageRegia;

const was = [window.innerWidth, window.innerHeight];
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  size.scale = 1;
  Object.assign(window, { innerWidth: was[0], innerHeight: was[1] });
});

/** A part as it is drawn: its elements and what dresses them, without the words. */
const drawn = (el: Element | null): string[] => (el ? [el, ...el.querySelectorAll('*')].map((e) => `${e.tagName} ${e.getAttribute('class') ?? ''}`) : []);
const show = (manager: boolean) => {
  localStorage.setItem('bw-regia-full-v1', manager ? '1' : '0');
  localStorage.setItem('bw-song-opens', '1');
  render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live} regia={manager ? regia : undefined} songOpen onSongOpenChange={vi.fn()} onClose={vi.fn()} />);
  const root = document.querySelector<HTMLElement>(manager ? '[data-regia-full]' : '[data-bw-stage]')!;
  const found = {
    layout: root.getAttribute('data-live-layout'),
    rows: [...root.querySelectorAll('[data-setlist-row]')].map((li) => {
      const row = li.querySelector('button')!.cloneNode(true) as HTMLElement;
      // How long it is: only who times the night needs it (the one thing its rows say more).
      row.querySelector('[data-row-length]')?.remove();
      return drawn(row);
    }),
    title: drawn(root.querySelector('[data-v2-strip-title], [data-v2-title-row] h2')),
    bar: [...root.querySelector('[data-v2-transport]')!.querySelectorAll('button')].map((b) => [b.getAttribute('data-state') ?? b.getAttribute('aria-label'), b.className]),
    options: within(root).getAllByRole('button', { name: 'Options' }).map((b) => b.className),
  };
  cleanup();
  return found;
};

describe('Live and the stage manager’s screen are one stage', () => {
  it.each([
    ['an iPad flat', 1180, 820, 'rail'],
    ['a computer', 1440, 900, 'rail'],
    ['an iPad upright', 820, 1180, 'topDeck'],
    ['a phone', 393, 852, 'strip'],
  ])('%s: the same layout, title, bar and Options', (_, w, h, layout) => {
    Object.assign(window, { innerWidth: w, innerHeight: h });
    const band = show(false);
    const manager = show(true);
    expect(band.layout).toBe(layout);
    expect(manager.layout).toBe(layout);
    if (layout === 'rail') expect(band.rows).toHaveLength(3);
    expect(manager.rows).toHaveLength(layout === 'strip' ? 0 : 3);
    const names = (bar: (string | null)[][]) => bar.map(([name]) => name).filter((n) => n !== 'Stop · Hold to stop');
    expect(names(band.bar)).toContain('play');
    expect(names(manager.bar)).toEqual(names(band.bar));
    expect(band.title).not.toEqual([]);
    expect(manager.title).toEqual(band.title);
    expect(manager.options).toEqual(band.options);
  });

  // My notes, Arrangement and Full screen were missing (Dec 27).
  it.each([[true], [false]])('the same Options, all of them, under the stage manager’s own rows (a browser’s full screen there: %s)', (browser) => {
    const el = document.documentElement as unknown as { requestFullscreen?: () => Promise<void> };
    if (browser) el.requestFullscreen = async () => {};
    try {
      Object.assign(window, { innerWidth: 1180, innerHeight: 820 });
      const parts = songs.map((s) => ({ ...s, lyrics: '[Verse]\n[A]Lights on the [D]harbor\n\n[Chorus]\n[E]Hold the [A]line' }));
      const rows = (manager: boolean) => {
        localStorage.setItem('bw-regia-full-v1', manager ? '1' : '0');
        localStorage.setItem('bw-song-opens', '1');
        render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={parts} bandId="b1" live={live} regia={manager ? regia : undefined} songOpen onSongOpenChange={vi.fn()} onClose={vi.fn()} />);
        const root = document.querySelector<HTMLElement>(manager ? '[data-regia-full]' : '[data-bw-stage]')!;
        fireEvent.click(within(root).getByRole('button', { name: 'Options' }));
        const sheet = document.querySelector<HTMLElement>('[data-v2-options-sheet]')!;
        const own = sheet.querySelector('[data-v2-options-regia]');
        own?.remove();
        const found = [...sheet.querySelectorAll('.bw-body, [role="radio"], button')].map((e) => e.getAttribute('aria-label') ?? e.textContent);
        cleanup();
        return found;
      };
      const band = rows(false);
      expect(band).toEqual(expect.arrayContaining(['My notes', 'Arrangement', 'Full screen', 'Text size', 'My key']));
      // The one row that isn't there: Full screen where no browser can give it (the apps, an iPhone's Safari). In the
      // apps the stage manager's screen is always the whole one (useStageFullScreen), so the switch would do nothing.
      const full = (s: string | null) => !browser && !!s?.startsWith('Full screen');
      // The views are over the words there, where there is room.
      const view = (s: string | null) => ['Lyrics', 'Lyrics & chords', 'Chord chart', 'Big chords'].includes(s!);
      expect(rows(true)).toEqual(band.filter((s) => !full(s) && !view(s)));
    } finally {
      delete el.requestFullscreen;
    }
  });

  it('Arrangement and My notes are of the song looked at, a cued one too', () => {
    Object.assign(window, { innerWidth: 1180, innerHeight: 820 });
    localStorage.setItem('bw-regia-full-v1', '1');
    const parts = songs.map((s) => ({ ...s, lyrics: '[Verse]\n[A]Lights on the [D]harbor\n\n[Chorus]\n[E]Hold the [A]line' }));
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={parts} bandId="b1" live={live} regia={regia} onClose={vi.fn()} />);
    const root = document.querySelector<HTMLElement>('[data-regia-full]')!;
    fireEvent.click(within(root).getByRole('button', { name: 'Next song' }));
    fireEvent.click(within(root).getByRole('button', { name: 'Options' }));
    fireEvent.click(within(document.querySelector<HTMLElement>('[data-v2-options-sheet]')!).getByRole('button', { name: /^Arrangement/ }));
    const sheet = screen.getByRole('dialog', { name: /^Arrangement/ });
    expect(sheet).toHaveTextContent('Coney Island Nights');
    expect(sheet).toHaveTextContent('Chorus');
  });

  // Seen at 320 in German at 200%: the sentence over the bar pushed Play and Stop off the screen.
  it.each([
    ['a small phone at 200%', 320, 568, 2, true],
    ['a small phone', 320, 568, 1, false],
    ['a phone at 200%', 393, 852, 2, true],
    ['a narrow phone at 200%', 360, 800, 2, true],
    ['the Duo closed at 200%', 466, 678, 2, true],
    ['the Duo closed on its side at 200%', 678, 466, 2, true],
    ['a phone at 130%', 393, 852, 1.3, false],
    ['a phone on its side at 200%', 667, 375, 2, true],
    ['an iPad upright at 200%', 820, 1180, 2, false],
  ])('%s, a song cued while another plays: the bar stays on the screen', (_, innerWidth, innerHeight, scale, short) => {
    Object.assign(window, { innerWidth, innerHeight });
    size.scale = scale;
    localStorage.setItem('bw-regia-full-v1', '1');
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live} regia={{ ...regia, status: 'playing', loadedId: 'r2', outputWarning: 'speaker' } as StageRegia} onClose={vi.fn()} />);
    const root = document.querySelector<HTMLElement>('[data-regia-full]')!;
    fireEvent.click(within(root).getByRole('button', { name: 'Next song' }));
    // Said all the same, whole: over the name where there is no room beside the bar.
    expect(!root.querySelector('[data-regia-cue]')).toBe(short);
    expect(root).toHaveTextContent('The band is playing Low Tide in Red Hook');
    // The warning is under the words, never in what scrolls: read halfway down, it is seen as it comes. The bar never shrinks and never scrolls.
    expect(within(root).getByRole('alert').closest('[data-regia-song]')).toBeNull();
    for (let e = root.querySelector('[data-v2-transport]')!.parentElement!; e !== root; e = e.parentElement!) expect(e.className).not.toContain('overflow-y-auto');
    expect(root.querySelector('.bw-regia-dock')!.className).toContain('shrink-0');
    // "SYNCHRON ABSPIELEN" beside Stop: whole, or Stop goes over it.
    const stop = within(root).getByRole('button', { name: /^Stop/ });
    expect(stop.parentElement!.className).toContain('flex-wrap-reverse');
    expect(stop.previousElementSibling!.className).toContain('min-w-min');
    expect(root.querySelector('[data-play-words]')).toHaveTextContent('Play in sync');
  });

  // With large text three lines of warning left no word of the song: two or three words there, the rest behind the tap.
  it.each([
    ['upright', 320, 568],
    ['on its side', 667, 375],
  ])('a small phone at 200%%, %s: the warning in a few words right under the song, all of it at a tap', (_, innerWidth, innerHeight) => {
    Object.assign(window, { innerWidth, innerHeight });
    size.scale = 2;
    localStorage.setItem('bw-regia-full-v1', '1');
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live} regia={{ ...regia, status: 'playing', loadedId: 'r1', outputWarning: 'speaker' } as StageRegia} onClose={vi.fn()} />);
    const root = document.querySelector<HTMLElement>('[data-regia-full]')!;
    const alert = within(root).getByRole('alert');
    expect(alert).toHaveTextContent(/^Plug in the mixer$/);
    expect(root.querySelector('[data-regia-song]')!.nextElementSibling).toContainElement(alert);
    fireEvent.click(within(alert).getByRole('button'));
    // (The stage manager's screen is a dialog of the same name: the sheet is the last of them.)
    expect(screen.getAllByRole('dialog', { name: 'Stage manager' }).pop()).toHaveTextContent('The sound is coming from this device’s speaker. Plug in the cable to the mixer.');
  });

  // Whatever comes while someone reads halfway down: under the song, never at the top of what scrolls.
  it.each([
    ['a song with no recording', { status: 'ready', error: { kind: 'no-audio', title: 'Low Tide in Red Hook' } }, 'No recording', '“Low Tide in Red Hook” has no audio: the band plays it live.', null, null],
    ['a slow download', { status: 'ready', error: { kind: 'load', reason: 'slow', title: 'Low Tide in Red Hook' } }, 'Slow download', '“Low Tide in Red Hook” can’t be played.', 'Try again', 'tryAgain'],
    ['the previous recording plays', { status: 'playing', loadedId: 'r2', previous: 'slow' }, 'Previous recording', 'Playing the previous recording. The new one isn’t loading.', null, null],
    ['the previous recording waits', { status: 'ready', loadedId: 'r2', previous: 'offline', previousHeld: true }, 'Previous recording', 'Only the previous recording is here: it doesn’t start with the count.', 'Play it by hand', 'toggle'],
  ])('a small phone at 200%%, %s: a short line under the words, the rest and its button a tap away', (_, now, brief, whole, button, does) => {
    Object.assign(window, { innerWidth: 320, innerHeight: 568 });
    size.scale = 2;
    localStorage.setItem('bw-regia-full-v1', '1');
    const it = { ...regia, tryAgain: vi.fn(), toggle: vi.fn(), ...now } as unknown as StageRegia;
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live} regia={it} onClose={vi.fn()} />);
    const root = document.querySelector<HTMLElement>('[data-regia-full]')!;
    const song = root.querySelector<HTMLElement>('[data-regia-song]')!;
    const line = within(song.nextElementSibling as HTMLElement).getByRole('button');
    expect(line).toHaveTextContent(new RegExp(`^${brief}$`));
    expect(within(song).queryByRole('button', { name: /Try again|Play it by hand/ })).toBeNull();
    expect(song).not.toHaveTextContent(/previous recording/i);
    fireEvent.click(line);
    const sheet = () => screen.getAllByRole('dialog', { name: 'Stage manager' }).pop()!;
    expect(sheet()).not.toBe(root);
    expect(sheet()).toHaveTextContent(whole);
    if (!button) return void expect(within(sheet()).queryByRole('button', { name: /Try again|Play it by hand/ })).toBeNull();
    fireEvent.click(within(sheet()).getByRole('button', { name: button }));
    expect(it[does as 'toggle']).toHaveBeenCalledOnce();
    expect(sheet()).toBe(root);
  });

  // The Duo as a laptop and as a book, seen Dec 27: "SUPERSTITIO / N" beside a wide button.
  it('the way back never takes the name’s room: beside it, where it is narrow, the arrow alone', () => {
    Object.assign(window, { innerWidth: 1180, innerHeight: 820 });
    localStorage.setItem('bw-regia-full-v1', '1');
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live} regia={regia} onClose={vi.fn()} />);
    const head = document.querySelector<HTMLElement>('[data-regia-title]')!;
    expect(head.className).toContain('@container');
    const back = within(head).getByRole('button', { name: 'Back to Live' });
    expect(within(back).getByText('Back to Live').className).toContain('@max-[600px]:hidden');
    expect(back.className).toMatch(/min-w-11.*min-h-11/);
  });

  it('no size and no button shape of its own in the stage manager’s files', async () => {
    const { readFileSync } = (await import(/* @vite-ignore */ FS)) as { readFileSync: (p: string, enc: 'utf8') => string };
    for (const f of ['StageRegia', 'StageRegiaFull', 'StageRegiaTransport']) {
      const src = readFileSync(`src/app/components/dashboard/${f}.tsx`, 'utf8');
      expect([f, ...(src.match(/text-\[\d[^\]]*\]/g) ?? [])]).toEqual([f]);
      // 16: a notice; 20: a card, a sheet's wide button (Exit Live). The bar's buttons are Live's.
      expect([f, ...(src.match(/rounded-\[(?!16px|20px)[^\]]*\]/g) ?? [])]).toEqual([f]);
    }
  });
});
