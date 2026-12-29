// The same file gives the same answer: a song's saved tempo is read, never measured again and called set.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { findGrid, query } = vi.hoisted(() => ({ findGrid: vi.fn(), query: vi.fn() }));
vi.mock('@/lib/songBand', async (orig) => ({ ...(await orig<typeof import('@/lib/songBand')>()), useOnlyMine: () => false }));
vi.mock('@/lib/track/grid', async (orig) => ({ ...(await orig<typeof import('@/lib/track/grid')>()), findGrid }));
vi.mock('@/lib/track/sound', async (orig) => ({ ...(await orig<typeof import('@/lib/track/sound')>()), useTrackSound: (slot: unknown) => (slot ? sound : undefined) }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: query }) }) }) } }));
vi.mock('../TrackScreen', () => ({ TrackScreen: () => null }));

import { useSongClock } from '@/app/components/songs/editor/useSongClock';
import { BackingTrackBox } from '../BackingTrackBox';
import { audioKey } from '@/lib/tempoMap';

const sound = { ms: 32000, click: undefined };
const REF = 'sb://song-files/b/s/track.m4a';
const map = { v: 1, audio: audioKey(REF), source: 'click', segments: [{ at: 1000, bpm: 120 }] };
const row = (more: object = {}) => ({ data: { audio_url: REF, tempo_map: map, first_downbeat_ms: 1000, line_timing: null, track_arrangement: null, ...more }, error: null });
const empty = { ref: null, file: null, link: '' };
const draft = (plan: unknown) => ({
  audio: { ref: REF, file: null, link: '' }, track: empty, backingTrack: true, plan, lyrics: 'north wall\ngreen door', bpm: '120',
  timeSignature: '4/4', chart: null, key: 'D', countInBars: 1, pickupBeats: 0, clock: null, lines: null, parts: null,
});

beforeEach(() => {
  findGrid.mockReset().mockResolvedValue({ bpm: 119.9, segments: [{ at: 20, bpm: 119.9 }], bar1: 20, from: 'audio' });
  query.mockReset();
});
afterEach(cleanup);

const setDraft = vi.fn();
const Box = ({ plan }: { plan: unknown }) => {
  const edit = React.useMemo(() => ({ draft: draft(plan), setDraft, pick: vi.fn(), set: vi.fn(), loaded: { id: 's', audio_url: REF } }) as never, [plan]);
  const clock = useSongClock(edit, false);
  return <BackingTrackBox edit={edit} clock={clock} liveV2={false} page={[false, vi.fn()]} />;
};
const open = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /^Make the words follow/ }));
  });
};
const planMade = () => setDraft.mock.calls.map((c) => (typeof c[0] === 'function' ? c[0](draft(null)) : c[0]).plan).filter(Boolean).pop();

describe('the song’s saved tempo', () => {
  it('is read when the lyrics changed and it was also timed again elsewhere', async () => {
    query.mockResolvedValue(row());
    setDraft.mockClear();
    const old = {
      v: 1, file: REF, bpm: 100, segments: [{ at: 0, bpm: 100 }], bar1: 0, from: 'hand', key: '', track: 1, click: 1,
      ok: { grid: true, sections: true, lyrics: true }, sections: [{ name: 'Verse', bars: 4, lines: [{ i: 0, t: 0 }] }],
      made: { bar1: 0, lines: '' },
    };
    render(<Box plan={old} />);
    await act(async () => {});
    await open();
    expect(planMade()).toMatchObject({ bpm: 120, from: 'file' });
    expect(findGrid).not.toHaveBeenCalled();
  });

  it('is not measured anew when it could not be read: that is said, and a tap reads it again', async () => {
    query.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
    setDraft.mockClear();
    render(<Box plan={null} />);
    await act(async () => {});
    expect(screen.getByText('The song’s tempo didn’t load. Tap to try again.')).toBeTruthy();
    await open();
    expect(findGrid).not.toHaveBeenCalled();
    expect(planMade()).toBeUndefined();
    query.mockResolvedValue(row());
    await open();
    expect(planMade()).toMatchObject({ bpm: 120, from: 'file', ok: { grid: true } });
    expect(findGrid).not.toHaveBeenCalled();
  });
});
