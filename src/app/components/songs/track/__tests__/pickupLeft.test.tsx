/**
 * A count that starts early (pickup_beats) is set in the old editor only: someone who set it while looking for the 1 had
 * no way to see it where the count-in is chosen. It is said there, with a way out; for everybody else, nothing.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/songBand', async (orig) => ({ ...(await orig<typeof import('@/lib/songBand')>()), useOnlyMine: () => false }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn() } }));

import { BackingTrackBox } from '../BackingTrackBox';

afterEach(cleanup);

const slot = { ref: null, file: null, link: '' };
const box = (pickupBeats: number) => {
  const draft = { audio: slot, track: slot, backingTrack: false, plan: null, lyrics: '', bpm: '120', timeSignature: '4/4', chart: null, key: 'D', countInBars: 1, pickupBeats };
  const edit = { draft, setDraft: vi.fn(), pick: vi.fn(), set: vi.fn(), loaded: { id: 's' } };
  const clock = { ready: true, row: {}, timing: null, parts: null, time: { segments: [], bar1: null, source: 'tap' } };
  render(<BackingTrackBox edit={edit as never} clock={clock as never} liveV2={false} page={[false, vi.fn()]} />);
  return edit;
};

describe('a count that starts before the 1, where the count-in is chosen', () => {
  it('nothing for everybody else', () => {
    box(0);
    expect(screen.getByRole('group', { name: 'Count-in' }).textContent).not.toContain('before the 1');
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
  it.each([
    [1, 'The band comes in 1 beat before the 1'],
    [3, 'The band comes in 3 beats before the 1'],
  ])('%i: said, with Remove', (n, line) => {
    const edit = box(n);
    expect(screen.getByRole('group', { name: 'Count-in' }).textContent).toContain(line);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(edit.set).toHaveBeenCalledWith('pickupBeats', 0);
  });
});
