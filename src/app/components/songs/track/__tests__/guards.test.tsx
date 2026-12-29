// The Track page's guards nobody covered: each test fails without its guard.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';

vi.mock('@/lib/songBand', async (orig) => ({ ...(await orig<typeof import('@/lib/songBand')>()), useOnlyMine: () => false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));

import { songMeter } from '@/lib/meter';
import { BackingTrackBox, planFor } from '../BackingTrackBox';
import { lineTicks, type PlanSection } from '@/lib/track/plan';
import { TrackSections } from '../TrackSections';
import { useMarking } from '../TrackScreen';
import type { Track } from '../useTrack';

afterEach(cleanup);

const meter = songMeter({ timeSignature: '4/4', chart: null });
const slot = { ref: null, file: null, link: '' };
const draft = { audio: slot, track: slot, backingTrack: false, plan: null, lyrics: 'north wall\ngreen door', bpm: '120', timeSignature: '4/4', chart: null, key: 'D', countInBars: 1 };
const clock = (ready: boolean) => ({ ready, row: {}, timing: null, parts: null, time: { segments: [], bar1: null, source: 'tap' } }) as never;
const sections: PlanSection[] = [{ name: 'Verse', bars: 4, lines: [{ i: 0, t: 0 }] }, { name: 'Chorus', bars: 4, lines: [{ i: 1, t: 0 }] }];

describe('opening the Track page', () => {
  it('waits until the times the song already has are read', () => {
    const setDraft = vi.fn();
    const edit = { draft, setDraft, pick: vi.fn(), set: vi.fn(), loaded: { id: 's' } } as never;
    const box = (ready: boolean) => <BackingTrackBox edit={edit} clock={clock(ready)} liveV2={false} page={[false, vi.fn()]} />;
    const { rerender } = render(box(false));
    fireEvent.click(screen.getByRole('button', { name: /^Count the song in bars/ }));
    expect(setDraft).not.toHaveBeenCalled();
    rerender(box(true));
    expect(setDraft).toHaveBeenCalled();
  });
  it('transposes nothing until somebody says which key the file is in', () => {
    expect(planFor(draft as never, null, false, clock(true), null).key).toBe('');
  });
});

const track = () => {
  const put = vi.fn();
  return {
    put,
    track: {
      plan: { sections, ok: { grid: true, sections: false, lyrics: true } },
      meter, starts: [0, 4], total: 8, len: 8, num: 4, sel: 0, tick: 0, hasFile: true, lines: [{}, {}], perBeat: 1,
      put, setSel: vi.fn(), setEar: vi.fn(), stop: vi.fn(), ear: null,
    } as unknown as Track,
  };
};
/** Where the lines were put, in ticks from bar 1. */
const places = (put: ReturnType<typeof vi.fn>) => lineTicks({ sections: put.mock.calls[0][0].sections }, meter).map((l) => l.tick);

describe('lines in place stay at their instant', () => {
  it('when a section gets a bar more (Sections)', () => {
    const t = track();
    render(<TrackSections track={t.track} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Verse: one bar more' }));
    expect(places(t.put)).toEqual([0, 16]);
  });
  it('when the parts are tapped while it plays', () => {
    const t = track();
    renderHook(() => useMarking(t.track)).result.current.endSections([0, 3], ['Verse', 'Chorus']);
    expect(places(t.put)).toEqual([0, 16]);
  });
});
