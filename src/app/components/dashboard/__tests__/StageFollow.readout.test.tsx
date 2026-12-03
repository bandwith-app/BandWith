import React from 'react';
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

import { FOLLOW_TEMPO_KEY, FollowChordReadout, readoutFontSize, useFollowTempo, type FollowSong } from '../StageFollow';
import { TransposeProvider } from '@/app/components/ui/Transpose';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead } from '@/lib/playhead';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
});

// Live v2, plan L3: "Now / Next chord" for players who only want chords.
const song: FollowSong = {
  id: 'r1',
  bpm: 120,
  chart: { v: 1, source: 'ireal', title: 'Canal Street', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F', 'G'] }, { chords: ['N.C.'] }] }] },
};

function Readout({ ms, chords = true, semitones = 0 }: { ms: number; chords?: boolean; semitones?: number }) {
  const state = startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: nowMs() - ms });
  const follow = useFollowTempo({ playhead: { state, mine: false, offset: 0, set: () => {}, clientId: 'me' }, song, isLeader: false, chords });
  return (
    <TransposeProvider semitones={semitones} songKey="C">
      <FollowChordReadout follow={follow} accent="#c6f432" />
    </TransposeProvider>
  );
}

describe('Now / Next chord readout', () => {
  it('the chord now, big, and the next change with the beats left', () => {
    render(<Readout ms={600} />);
    expect(screen.getByLabelText('Now: C')).toHaveTextContent('C');
    expect(screen.getByText('Next: F in 3 beats')).toBeInTheDocument();
  });

  it('one beat left says "1 beat"; N.C. reads as words', () => {
    render(<Readout ms={2_600} />);
    expect(screen.getByText('Next: G in 1 beat')).toBeInTheDocument();
    cleanup();
    render(<Readout ms={3_700} />);
    expect(screen.getByText('Next: No chord in 1 beat')).toBeInTheDocument();
  });

  it('during the count-in, the first chord without "in 0 beats" (release gate 12-03)', () => {
    // The playhead starts in a second: the count-in is on, the song not yet.
    render(<Readout ms={-1_000} />);
    expect(screen.queryByText(/in 0 beats/)).toBeNull();
    expect(screen.getByText('Next: C')).toBeInTheDocument();
  });

  it('transposed like the song on this phone', () => {
    render(<Readout ms={600} semitones={2} />);
    expect(screen.getByLabelText('Now: D')).toBeInTheDocument();
  });

  it('nothing without live v2', () => {
    const { container } = render(<Readout ms={600} chords={false} />);
    expect(container.querySelector('[data-follow-chord-readout]')).toBeNull();
  });
});

// Owner 12-02 (iPad, Stage manager): in "Big chords" the next-chord line was
// as big as the chord, and "No chord" broke letter by letter down the screen.
function BigReadout({ ms }: { ms: number }) {
  const state = startPlayhead({ from: 'leader', songId: 'r1', bpm: 120, startAt: nowMs() - ms });
  const follow = useFollowTempo({ playhead: { state, mine: false, offset: 0, set: () => {}, clientId: 'me' }, song, isLeader: false, chords: true });
  return (
    <TransposeProvider semitones={0} songKey="C">
      <FollowChordReadout follow={follow} accent="#c6f432" size="big" />
    </TransposeProvider>
  );
}

describe('Big chords readout', () => {
  it('only the chord is giant; the next change stays a readable line under it', () => {
    render(<BigReadout ms={600} />);
    const now = screen.getByLabelText('Now: C');
    expect(now.style.getPropertyValue('--chord-size')).toMatch(/cqw/);
    expect(now.className).toMatch(/whitespace-nowrap/);
    expect(now.className).not.toMatch(/overflow-wrap:anywhere/);
    const next = screen.getByText('Next: F in 3 beats');
    expect(next.style.fontSize).toBe('');
    expect(next.className).not.toMatch(/display/);
  });

  it('no chord is the short N.C. on one line, and still says "No chord" to a screen reader', () => {
    render(<BigReadout ms={4_200} />);
    const now = screen.getByLabelText('Now: No chord');
    expect(now).toHaveTextContent(/^N\.C\.$/);
  });

  it('a long chord gets a smaller size than a short one, so it fits the width', () => {
    const big = (label: string) => readoutFontSize(label);
    expect(parseFloat(big('Bbmaj7/F').match(/([\d.]+)cqw/)![1])).toBeLessThan(parseFloat(big('F').match(/([\d.]+)cqw/)![1]));
  });
});
