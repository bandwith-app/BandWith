/** 2.0: a PDF or photos in Live are read as everywhere else: on every screen of it, as large and as dark as this person wants. */
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/pages/store', async (orig) => ({ ...(await orig<object>()), useSongPaper: () => ({ paper: null, ready: true }), pageFile: async () => new Blob(['x']) }));
vi.mock('@/lib/pages/draw', async (orig) => ({ ...(await orig<object>()), openPages: async () => ({ kind: 'picture', url: '', count: 1, w: 100, h: 140, close: () => {} }), drawPage: () => ({ canvas: Promise.resolve(null), cancel: () => {} }) }));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { FloorWedgeMode } from '@/app/components/duo/modes/FloorWedgeMode';
import { ScoreView } from '@/app/components/ui/ScoreView';
import { computePosture, SETTLE_MS, updatePosture } from '@/lib/posture';
import { __resetPageLook } from '@/lib/songPage/pageLook';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const songs = [
  { id: 'r1', songId: 's1', title: 'Ferry Lights', key: 'G', bpm: 88, lyrics: 'Lights on the ferry', score: 'sb://song-files/b1/chart/ferry.pdf' },
  { id: 'r2', songId: 's2', title: 'Harbor Lights', key: 'G', bpm: 96, lyrics: 'Lights on the harbor', score: 'sb://song-files/b1/chart/harbor.pdf' },
] as unknown as StageSong[];
const controls = {
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), canStrike: true, toggleSkip: vi.fn(), v2: true,
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  countIn: { state: null, mine: false, offset: 0, set: vi.fn() },
  playhead: { state: null, mine: false, offset: 0, set: vi.fn(), clientId: 'me' },
} as unknown as StageLiveControls;
const regia = {
  available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
  readiness: { withAudio: 0, ready: 0, missing: 0, noAudio: 2 }, downloading: null, cached: new Set(), audio: {}, failed: [],
  retry: vi.fn(), nextPlayable: null, checking: false, error: null, play: vi.fn(), toggle: vi.fn(),
  stop: vi.fn(), playing: false, loadedIndex: -1, output: null, outputWarning: null, playExtra: vi.fn(), keepAwake: false,
} as unknown as StageRegia;
const pages = (inside: ParentNode = document) => inside.querySelector<HTMLElement>('[data-pages]');
const wide = () => pages()!.querySelector<HTMLElement>('[data-page-box]')!.parentElement!.style.width;

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', undefined);
  localStorage.clear();
  localStorage.setItem('bw-song-page-v2', 'on');
  // "Songs open on: Score", from the song's page.
  localStorage.setItem('bw-song-opens', 'score');
  __resetPageLook();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  act(() => void updatePosture(computePosture({ viewport: { w: 393, h: 852 } })));
});

describe('pages in Live', () => {
  it('Options: the size of the page and dark pages take the place of the text size, which does nothing there', async () => {
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="b1" live={controls} onClose={vi.fn()} />);
    await waitFor(() => expect(pages()).toBeTruthy());
    fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
    const sheet = within(screen.getByRole('dialog', { name: 'Options' }));
    expect(sheet.queryByText('Text size')).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Bigger page' }));
    expect(wide()).toBe('125%');
    expect(sheet.getByText('125%')).toBeTruthy();
    fireEvent.click(sheet.getByRole('switch', { name: /Dark pages/ }));
    expect(pages()!.hasAttribute('data-dark-pages')).toBe(true);
    // The words have their letters.
    fireEvent.click(sheet.getByRole('radio', { name: 'Lyrics' }));
    expect(sheet.getByText('Text size')).toBeTruthy();
    expect(sheet.queryByText('Page size')).toBeNull();
  });
  it('the stage manager reads the pages of the song looked at too, not only of the one playing', async () => {
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="b1" live={controls} regia={regia} onClose={vi.fn()} />);
    const full = document.querySelector<HTMLElement>('[data-regia-full]')!;
    fireEvent.click(within(full).getAllByRole('button', { name: 'Cue Harbor Lights' })[0]);
    await waitFor(() => expect(pages(full)).toBeTruthy());
  });
  it('the stage manager’s views say Score on the pages, and one tap goes to the words and back', async () => {
    const set = [{ ...songs[0], score: null }, songs[1]] as unknown as StageSong[];
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={set} bandId="b1" live={controls} regia={regia} onClose={vi.fn()} />);
    const full = document.querySelector<HTMLElement>('[data-regia-full]')!;
    const views = () => {
      if (!screen.queryByRole('dialog', { name: 'Options' })) fireEvent.click(within(full).getByRole('button', { name: 'Options' }));
      return within(screen.getByRole('dialog', { name: 'Options' }));
    };
    const cue = () => fireEvent.click(within(full).getAllByRole('button', { name: 'Cue Harbor Lights' })[0]);
    // The band's song has no pages: its words, and no Score to pick.
    expect(views().queryByRole('radio', { name: 'Score' })).toBeNull();
    cue();
    await waitFor(() => expect(pages(full)).toBeTruthy());
    expect(views().getByRole('radio', { name: 'Score' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(views().getByRole('radio', { name: 'Lyrics' }));
    expect(pages(full)).toBeNull();
    fireEvent.click(views().getByRole('radio', { name: 'Score' }));
    await waitFor(() => expect(pages(full)).toBeTruthy());
  });
  it('a view picked on a song without pages leaves the pages of the others open', async () => {
    const set = [{ ...songs[0], score: null }, songs[1]] as unknown as StageSong[];
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={set} bandId="b1" live={controls} regia={regia} onClose={vi.fn()} />);
    const full = document.querySelector<HTMLElement>('[data-regia-full]')!;
    fireEvent.keyDown(window, { key: '1' });
    fireEvent.click(within(full).getAllByRole('button', { name: 'Cue Harbor Lights' })[0]);
    await waitFor(() => expect(pages(full)).toBeTruthy());
  });
  it('the Duo lying as a laptop shows them, with their size', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    act(() => void updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' })));
    act(() => void vi.advanceTimersByTime(SETTLE_MS));
    vi.useRealTimers();
    render(<FloorWedgeMode songs={songs as never} title="Gig" lyricsOn onLyricsOnChange={vi.fn()} />);
    await waitFor(() => expect(pages()).toBeTruthy());
    act(() => void fireEvent.click(screen.getByRole('button', { name: 'Bigger page' })));
    expect(wide()).toBe('125%');
    expect(screen.queryByRole('button', { name: 'Bigger text' })).toBeNull();
  });
  it('a score that opens outside: its button is never lime, beside it there is Play', async () => {
    render(<ScoreView score="https://files.example/ferry" songId="s1" title="Ferry Lights" />);
    expect((await screen.findByRole('button', { name: 'Open the score' })).className).not.toMatch(/bg-accent/);
  });
});

describe('a song with only a PDF or photos is a song to read in Live', () => {
  const pdf = (n: number, title: string) => ({ id: `r${n}`, songId: `s${n}`, title, score: `sb://song-files/b1/chart/${n}.pdf` });
  const bare = { id: 'r9', songId: 's9', title: 'Canal Street' };
  const at = (index: number, more: object = {}) => ({ ...controls, index, ...more }) as unknown as StageLiveControls;
  const member = { isLeader: false, canReorder: false, canStrike: false, toggleSkip: undefined };
  const show = (set: unknown[], live: StageLiveControls, more: object = {}) =>
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={set as StageSong[]} bandId="b1" live={live} onClose={vi.fn()} {...more} />);

  beforeEach(() => localStorage.removeItem('bw-song-opens'));

  it.each([['admin', {}], ['member', member]])('%s: Live opens on the pages, in a gig and in a rehearsal', async (_, who) => {
    for (const kind of ['gig', 'rehearsal'] as const) {
      show([pdf(1, 'Ferry Lights'), pdf(2, 'Harbor Lights')], at(0, who), { kind });
      await waitFor(() => expect(pages()).toBeTruthy());
      cleanup();
    }
  });
  it('without the new Live too: the Score view is there to open', async () => {
    show([pdf(1, 'Ferry Lights')], at(0, { v2: false }));
    fireEvent.click(screen.getByRole('tab', { name: 'Score' }));
    await waitFor(() => expect(pages()).toBeTruthy());
  });
  it('the stage manager, on the card and full screen', async () => {
    show([pdf(1, 'Ferry Lights'), pdf(2, 'Harbor Lights')], at(0), { regia });
    const full = () => document.querySelector<HTMLElement>('[data-regia-full]')!;
    await waitFor(() => expect(pages(full())).toBeTruthy());
    fireEvent.click(within(full()).getByRole('button', { name: 'Back to Live' }));
    await waitFor(() => expect(document.querySelector('[data-live-song] [data-pages]')).toBeTruthy());
  });
  it('a setlist of words, a PDF and nothing: each song shows what it has', async () => {
    const set = [{ ...songs[0], score: undefined }, pdf(2, 'Harbor Lights'), bare];
    const { rerender } = show(set, at(0));
    const on = (i: number) => rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={set as unknown as StageSong[]} bandId="b1" live={at(i)} onClose={vi.fn()} />);
    expect(screen.getAllByText('Lights on the ferry').length).toBeGreaterThan(0);
    expect(pages()).toBeNull();
    on(1);
    await waitFor(() => expect(pages()).toBeTruthy());
    on(2);
    expect(pages()).toBeNull();
    expect(screen.getByText('No lyrics or chart yet')).toBeTruthy();
  });
  it('nothing on any song: the setlist, as before', () => {
    show([bare], at(0));
    expect(document.querySelector('[data-live-song]')).toBeNull();
  });
});
