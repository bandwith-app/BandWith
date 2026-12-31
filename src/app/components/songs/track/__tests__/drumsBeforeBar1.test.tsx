/** Where the count-in is chosen: whether the file's own drums play before bar 1. Only the person can say so. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/songBand', async (orig) => ({ ...(await orig<typeof import('@/lib/songBand')>()), useOnlyMine: () => false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), selection: vi.fn() } }));

import { BackingTrackBox } from '../BackingTrackBox';

afterEach(cleanup);

const url = 'sb://song-files/band-1/audio/brooklyn.mp3';
const slot = { ref: null, file: null, link: '' };
const plan = { v: 1, file: url, key: '', bpm: 120, segments: [{ at: 4000, bpm: 120 }], bar1: 4000, from: 'audio', ok: { grid: true, sections: true, lyrics: false }, sections: [{ name: 'Verse', bars: 8, lines: [] }], track: 1, click: 0.7 };
const box = (over: Record<string, unknown> = {}) => {
  const draft = { audio: { ...slot, ref: url }, track: slot, backingTrack: true, plan, lyrics: '', bpm: '120', timeSignature: '4/4', chart: null, key: 'D', countInBars: 1, pickupBeats: 0, ...over };
  const edit = { draft, setDraft: vi.fn(), pick: vi.fn(), set: vi.fn(), loaded: { id: 's' } };
  const clock = { ready: true, row: {}, timing: null, parts: null, time: { segments: [], bar1: null, source: 'tap' } };
  render(<BackingTrackBox edit={edit as never} clock={clock as never} liveV2 page={[false, vi.fn()]} />);
  return edit;
};
const toggle = () => screen.queryByRole('switch', { name: 'Drums before bar 1' });

describe('drums before bar 1, said where the count-in is chosen', () => {
  it('a track with bar 1 set and something before it: asked, and kept with the plan', () => {
    const edit = box();
    expect(toggle()).not.toBeChecked();
    fireEvent.click(toggle()!);
    const write = edit.setDraft.mock.calls[0][0] as (d: { plan: object }) => { plan: object };
    expect(write({ plan }).plan).toEqual({ ...plan, drums: true });
  });

  it.each([
    ['not played over', { backingTrack: false }],
    ['the count is in the track', { countInBars: 0 }],
    ['nothing before bar 1', { plan: { ...plan, bar1: 0 } }],
    ['bar 1 not confirmed', { plan: { ...plan, ok: { grid: false, sections: false, lyrics: false } } }],
    ['no plan', { plan: null }],
  ])('%s: nothing is asked', (_why, over) => {
    box(over);
    expect(toggle()).toBeNull();
  });
});
