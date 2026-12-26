import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const clock = vi.hoisted(() => ({ is: null as { trackId: string; position: number; playing: boolean; stalled: boolean } | null }));
vi.mock('@/lib/audioPlayer', async (orig) => ({ ...(await orig<object>()), playerClock: () => clock.is }));

import { SetGlance, secondsLeft } from '../SetGlance';

const songs = [
  { id: 'a', title: 'Ferry Lights', key: 'G', bpm: 96, seconds: 240, sounds: true },
  { id: 'b', title: 'Paper Boats', key: 'D', inSet: 'B', bpm: 104, seconds: 180, sounds: true },
  { id: 'c', title: 'Harbor Lights', key: 'Eb', bpm: null, seconds: 200, sounds: true },
];
afterEach(() => {
  cleanup();
  clock.is = null;
});
const text = () => screen.getByRole('group').textContent!;

describe('a setlist read from a distance, on the Duo standing as a laptop', () => {
  it('not started: the first song, its key and what comes after it', () => {
    render(<SetGlance songs={songs} index={null} playing={false} />);
    expect(text()).toContain('First song');
    expect(text()).toContain('Ferry Lights');
    expect(text()).toContain('96 BPM');
    expect(text()).toContain('Next: Paper Boats');
    // How long it is stands under the setlist's name already.
    expect(text()).not.toContain('left');
  });
  it('playing: the song it is on, in this setlist’s key, and how long is left', () => {
    clock.is = { trackId: 'b', position: 80, playing: true, stalled: false };
    render(<SetGlance songs={songs} index={1} playing />);
    expect(text()).toContain('Now playing');
    expect(text()).toContain('2 of 3');
    expect(text()).toContain('Paper Boats');
    expect(screen.getByRole('group').querySelector('[data-moved="-3"]')).toBeTruthy();
    expect(text()).toContain('5 min left');
  });
  it('the last song has nothing after it; another song in the player doesn’t shorten this one', () => {
    clock.is = { trackId: 'zz', position: 190, playing: false, stalled: false };
    render(<SetGlance songs={songs} index={2} playing={false} />);
    expect(text()).toContain('Paused');
    expect(text()).toContain('3 min left');
    expect(text()).not.toContain('Next');
  });
  it('while it plays, a song with no recording is passed over: not the next one, not in the time left', () => {
    const some = [songs[0], { ...songs[1], sounds: false }, songs[2]];
    clock.is = { trackId: 'a', position: 0, playing: true, stalled: false };
    const { rerender } = render(<SetGlance songs={some} index={0} playing />);
    expect(text()).toContain('Next: Harbor Lights');
    expect(text()).toContain('7 min left');
    rerender(<SetGlance songs={some} index={null} playing={false} />);
    expect(text()).toContain('Next: Paper Boats');
  });
  it('the time left never goes under zero', () => {
    expect(secondsLeft(songs, 2, 999)).toBe(0);
    expect(secondsLeft(songs, 0)).toBe(620);
  });
});
