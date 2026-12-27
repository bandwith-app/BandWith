import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, render, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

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
    title: drawn(root.querySelector('[data-v2-strip-title], [data-v2-title-row] [data-v2-number-title]')),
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
  ])('%s: the same layout, rows, title, bar and Options', (_, w, h, layout) => {
    Object.assign(window, { innerWidth: w, innerHeight: h });
    const band = show(false);
    const manager = show(true);
    expect(band.layout).toBe(layout);
    expect(manager.layout).toBe(layout);
    if (layout === 'rail') expect(band.rows).toHaveLength(3);
    expect(manager.rows).toEqual(band.rows);
    expect(band.bar.map(([name]) => name)).toContain('play');
    expect(manager.bar).toEqual(band.bar);
    expect(manager.title).toEqual(band.title);
    expect(manager.options).toEqual(band.options);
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
