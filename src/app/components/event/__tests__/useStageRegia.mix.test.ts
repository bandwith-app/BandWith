// A file in another key, or with its click, that isn't there: the file as it is never takes its place by itself.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/track/live', async (original) => ({ ...(await original<typeof import('@/lib/track/live')>()), liveTrackUrl: async () => null }));

import { loadRecording } from '../useStageRegia';

describe('loading the recording to play', () => {
  const player = () => ({ load: vi.fn(async () => true), unload: vi.fn() });
  it.each([
    ['another key', { plan: null, shift: -2, split: false }],
    ['the click on the right', { plan: null, shift: 0, split: true }],
  ])('%s not made: nothing is loaded', async (_, how) => {
    const p = player();
    const got = await loadRecording(p as never, 'sb://song-files/a.wav', 's', () => true, { ...how, meter: { time: '4/4' } } as never, 10);
    expect(got).toMatchObject({ ok: false, mix: true });
    expect(p.load).not.toHaveBeenCalled();
  });
});
