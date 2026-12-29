/** Eighth walk: one true thing about a long file, and no asking again once the taps are in. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import { songMeter } from '@/lib/meter';
import { LONGEST_MS } from '@/lib/track/mix';
import type { PlanSection } from '@/lib/track/plan';
import { TrackLyrics } from '../TrackLyrics';
import { useMarking } from '../TrackScreen';
import { TrackSections } from '../TrackSections';
import { TrackSound } from '../TrackSound';
import type { Track } from '../useTrack';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), confirm: vi.fn() } }));
afterEach(cleanup);

const meter = songMeter({ timeSignature: '4/4', chart: null });
const sections: PlanSection[] = [{ name: 'Verse', bars: 4, lines: [{ i: 0, t: 0 }, { i: 1, t: 8 }] }];
const base = (plan: Record<string, unknown>, more: Record<string, unknown> = {}) =>
  ({
    plan: { sections, key: '', track: 1, click: 1, ok: { grid: true, sections: false, lyrics: false }, ...plan },
    draft: { title: 'Paper Boats', key: 'G', lyrics: 'north wall\ngreen door' },
    meter, num: 4, perBeat: 1, starts: [0], total: 4, len: 4, sel: 0, tick: 0, now: 0, playing: false, hasFile: true,
    lines: [{ text: 'north wall' }, { text: 'green door' }],
    all: [{ i: 0, tick: 0 }, { i: 1, tick: 8 }],
    out: 'stereo', paid: true, sound: { ms: 1000, click: null }, shift: 0, keyFailed: null,
    ...more,
  }) as unknown as Track;
const lime = (root: HTMLElement) => [...root.querySelectorAll('button[data-variant="primary"]')].map((b) => b.textContent);

describe('a file over 7 minutes, in another key', () => {
  const long = { sound: { ms: LONGEST_MS + 1000, click: null }, shift: 3 };
  it('never says the track plays higher', () => {
    const { container } = render(<TrackSound track={base({ key: 'E' }, { ...long, keyFailed: 'long' })} />);
    expect(container.textContent).not.toMatch(/semitone|sound artificial/);
  });
  it('asked to play as it is, says once why the key stays', () => {
    const { container } = render(<TrackSound track={base({ key: 'E' }, long)} />);
    expect(container.textContent).not.toMatch(/semitone|sound artificial/);
    expect(container.textContent!.match(/Longer than 7 minutes/g)).toHaveLength(1);
  });
});

describe('after every line was tapped', () => {
  it('says so, and “They follow” is the one lime button', () => {
    const { container } = render(<TrackLyrics track={base({ tapped: [0, 1] })} onDone={vi.fn()} />);
    expect(container.textContent).toContain('You placed every line.');
    expect(container.textContent).not.toContain('guess');
    expect(lime(container)).toEqual(['They follow']);
  });
  it('one line not tapped: still a guess, and Tap along leads', () => {
    const { container } = render(<TrackLyrics track={base({ tapped: [0] })} onDone={vi.fn()} />);
    expect(lime(container)).toEqual(['Tap along']);
  });
  it('the parts by ear: the same', () => {
    const { container } = render(<TrackSections track={base({ partsTapped: true })} onDone={vi.fn()} />);
    expect(container.textContent).toContain('You placed every part.');
    expect(lime(container)).toEqual(['They match']);
  });
  it('tapping writes it down', () => {
    const put = vi.fn();
    const ear = { kind: 'lyrics', k: 0, at: [0], all: true };
    const t = base({}, { ear, put, setEar: vi.fn(), stop: vi.fn(), setSel: vi.fn(), deckNow: () => 2000 });
    (t.plan as { bpm: number; bar1: number; segments: unknown[] }).bpm = 120;
    Object.assign(t.plan, { bar1: 0.001, segments: [] });
    renderHook(() => useMarking(t)).result.current.hit();
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ tapped: [0, 1] }));
    const names = base({ bpm: 120, bar1: 0.001, segments: [] }, { put, setEar: vi.fn(), stop: vi.fn(), setSel: vi.fn(), ear: null });
    renderHook(() => useMarking(names)).result.current.endSections([0], ['Verse']);
    expect(put).toHaveBeenLastCalledWith(expect.objectContaining({ partsTapped: true }));
  });
});
