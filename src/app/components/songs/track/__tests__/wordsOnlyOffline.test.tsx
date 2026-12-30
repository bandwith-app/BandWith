/** With no signal the song's times can't be read; a change of words alone measures nothing, so it can be checked. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('@/lib/songBand', async (orig) => ({ ...(await orig<typeof import('@/lib/songBand')>()), useOnlyMine: () => false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/track/sound', async (orig) => ({ ...(await orig<object>()), useTrackSound: () => ({ ms: 60_000 }) }));
vi.mock('../TrackScreen', () => ({ TrackScreen: () => null }));

import { BackingTrackBox } from '../BackingTrackBox';

afterEach(cleanup);

const url = 'sb://song-files/band-1/audio/brooklyn.mp3';
const slot = { ref: null, file: null, link: '' };
const plan = { v: 1, file: url, key: '', bpm: 120, segments: [{ at: 4000, bpm: 120 }], bar1: 4000, from: 'audio', ok: { grid: true, sections: true, lyrics: true }, sections: [{ name: 'Verse', bars: 8, lines: ['Old words on the bridge'] }], track: 1, click: 0.7 };

const open = (lyrics: string) => {
  const draft = { audio: { ...slot, ref: url }, track: slot, backingTrack: true, plan, lyrics, bpm: '120', timeSignature: '4/4', chart: null, key: 'D', countInBars: 1, pickupBeats: 0, lineTimes: null, lines: null, clock: null };
  const edit = { draft, setDraft: vi.fn(), pick: vi.fn(), set: vi.fn(), loaded: { id: 's' } };
  const clock = { ready: true, unread: true, reread: vi.fn(), source: url, row: {}, timing: null, parts: null, time: { segments: [], bar1: null, source: 'tap' } };
  render(<BackingTrackBox edit={edit as never} clock={clock as never} liveV2 page={[false, vi.fn()]} />);
  return { edit, clock };
};
const row = () => screen.getByRole('button', { name: /Make the words follow/ });

describe('Track with the song’s times unread (offline)', () => {
  it('only the words changed: they are checked, on the tempo the plan has', async () => {
    const { edit, clock } = open('## Verse\nNew words under the lights\nAnd one more line');
    expect(row()).toHaveTextContent('The lyrics changed: check them');
    fireEvent.click(row());
    await waitFor(() => expect(edit.setDraft).toHaveBeenCalled());
    const write = edit.setDraft.mock.calls[edit.setDraft.mock.calls.length - 1][0] as (d: object) => { plan: { bpm: number; bar1: number; ok: { grid: boolean } } };
    expect(write({}).plan).toMatchObject({ bpm: 120, bar1: 4000, ok: { grid: true } });
    expect(clock.reread).not.toHaveBeenCalled();
  });
});
