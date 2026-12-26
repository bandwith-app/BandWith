/** Repertoire 2.0, block 6: a setlist's own key (330) is the one Live shows and reads in, for everyone. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));

import { StageMode, type StageLiveControls } from '../StageMode';
import { FloorWedgeMode } from '../../duo/modes/FloorWedgeMode';
import { songFromRow } from '@/lib/livePack';
import { computePosture, SETTLE_MS, updatePosture } from '@/lib/posture';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
});

const song = { id: 's1', title: 'Paper Boats', artist: 'Hudson Line', key: 'C', bpm: 96, lyrics: '[C]Paper boats on the [F]river' };
const of = (key: string | null) => [songFromRow({ id: 'r1', song_id: 's1', set_number: 1, position: 1, key, song }, '')] as never[];
const live: StageLiveControls = {
  index: 0, select: vi.fn(), go: vi.fn(), following: true, setFollowing: vi.fn(), leaderSeen: true, connected: true,
  isLeader: false, canReorder: false, move: vi.fn(), saveState: 'idle', skipped: new Set(), click: { state: null, mine: true, offset: 0, setOn: vi.fn() },
};
const show = (key: string | null) => {
  render(<StageMode kind="gig" title="Rooftop Session" dateLabel="Fri 8 Jan" date="2027-01-08" steps={[]} songs={of(key)} live={live} onClose={vi.fn()} />);
  const tabs = within(screen.getByRole('tablist', { name: 'Setlist' })).getAllByRole('tab');
  fireEvent.click(tabs[tabs.length - 1]);
};

/** What is on screen, word by word (textContent runs a chord into its line). */
const words = () => document.body.innerHTML.replace(/<[^>]*>/g, ' ');

describe('a setlist’s own key in Live', () => {
  it('its key is on screen and the chords are in it', () => {
    show('D');
    expect(words()).toMatch(/\bD\b/);
    expect(words()).toMatch(/\bG\b/);
    expect(words()).not.toMatch(/\bF\b/);
  });

  it('mine goes on top, counted from it', () => {
    localStorage.setItem('bw-transpose:s1', '1');
    show('D');
    // C, in D here, one more for me: E♭.
    expect(words()).toMatch(/E[b♭]/);
  });

  it('none: as before', () => {
    show(null);
    expect(words()).toMatch(/\bF\b/);
  });

  it('on the wedge too', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    act(() => updatePosture(computePosture({ viewport: { w: 669, h: 900 }, division: { x: 0, y: 440, w: 669, h: 20 }, hinge: 'half-open' })));
    act(() => void vi.advanceTimersByTime(SETTLE_MS));
    vi.useRealTimers();
    render(<FloorWedgeMode songs={of('D')} title="Rooftop Session" lyricsOn onLyricsOnChange={vi.fn()} />);
    expect(words()).toMatch(/\bD\b/);
    expect(words()).not.toMatch(/\bF\b/);
    cleanup();
    // Without its words the key is large, and says by how much.
    render(<FloorWedgeMode songs={of('D')} title="Rooftop Session" lyricsOn={false} onLyricsOnChange={vi.fn()} />);
    expect(document.querySelector('dd [data-moved="2"]')!.textContent).toContain('D +2');
    cleanup();
    act(() => updatePosture(computePosture({ viewport: { w: 393, h: 852 } })));
  });

  it('the list of songs reads title, artist, then the key', () => {
    render(<StageMode kind="gig" title="Rooftop Session" dateLabel="Fri 8 Jan" date="2027-01-08" steps={[]} songs={of('D')} live={live} onClose={vi.fn()} />);
    const row = screen.getByRole('button', { name: /Paper Boats/ }).innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(row).toMatch(/Paper Boats .*Hudson Line .*D \+2/);
  });

  it('says by how much in the list of songs too; a song in its own key says only that', () => {
    const list = (key: string | null) => render(<StageMode kind="gig" title="Rooftop Session" dateLabel="Fri 8 Jan" date="2027-01-08" steps={[]} songs={of(key)} live={live} onClose={vi.fn()} />);
    list('D');
    expect(screen.getByRole('button', { name: /Paper Boats/ }).querySelector('[data-moved="2"]')!.textContent).toContain('D +2');
    cleanup();
    list(null);
    expect(document.querySelector('[data-moved]')).toBeNull();
    expect(document.body.textContent).not.toContain('+0');
  });
});
