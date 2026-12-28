/** E4 (the walk of Dec 27): the night has two sets and Live showed eleven songs in a row: the break was invisible. */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const size = { w: window.innerWidth, h: window.innerHeight };
const setSize = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};
beforeEach(() => {
  localStorage.clear();
  setSize(390, 844);
});
afterEach(() => {
  cleanup();
  setSize(size.w, size.h);
});

const songs: StageSong[] = ['Canal Street', 'Superstition', 'Valerie', 'Harbor Lights'].map((title, i) => ({ id: `r${i + 1}`, songId: `s${i + 1}`, title, lyrics: 'Rain on the rooftop', setNumber: i < 2 ? 1 : 2 }));
const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  v2: true, index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: true, canReorder: true, move: vi.fn(), saveState: 'idle', skipped: new Set(), ...over,
});
const show = (over?: Partial<StageLiveControls>, list = songs) => render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={list} live={live(over)} onClose={vi.fn()} />);
const words = (el: Element) => [...el.querySelectorAll('li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());

describe('two sets in one night', () => {
  it('a phone: the list says where each set starts, the numbers go on', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist/ }));
    const rows = words(screen.getAllByRole('list', { name: 'Setlist' }).find((l) => /Valerie/.test(l.textContent!))!);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toBe('Set 1');
    expect(rows[1]).toMatch(/^01/);
    expect(rows[3]).toBe('Set 2');
    expect(rows[4]).toMatch(/^03/);
    // Rows keep their place for a tap.
    const l = live();
    cleanup();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Go to Valerie' }));
    expect(l.select).toHaveBeenCalledWith(2);
  });

  it('the list beside the song too (a tablet)', () => {
    setSize(1024, 768);
    show();
    const rows = words(within(document.querySelector('[data-v2-rail]') as HTMLElement).getByRole('list', { name: 'Setlist' }));
    expect([rows[0], rows[3]]).toEqual(['Set 1', 'Set 2']);
  });

  it('where Next is written: the last song of the set says so, the others don’t', () => {
    show({ index: 1 });
    expect(document.querySelector('[data-v2-strip-next]')).toHaveTextContent('Last of set 1 · Next · Valerie');
    expect(screen.getByRole('button', { name: /Last of set 1\. Next: Valerie/ })).toBeTruthy();
    cleanup();
    show({ index: 0 });
    expect(document.querySelector('[data-v2-strip-next]')).toHaveTextContent(/^Next · Superstition$/);
    cleanup();
    setSize(820, 1180);
    show({ index: 1 });
    expect(document.querySelector('[data-v2-cue]')).toHaveTextContent('Last of set 1 · Next song 03 Valerie');
  });

  it('one set: no name for it', () => {
    show({ index: 1 }, songs.map((s) => ({ ...s, setNumber: 1 })));
    expect(document.querySelector('[data-v2-strip-next]')).toHaveTextContent(/^Next · Valerie$/);
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist/ }));
    expect(screen.queryByText('Set 1')).toBeNull();
  });
});
