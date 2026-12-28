// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountCard } from '../reading/SongPlayParts';
import type { SongPlay } from '../reading/useSongPlay';
import { liveReadiness } from '@/lib/liveReadiness';

// Walk D4: a song with no tempo counts at 120, which is the app's number and not the song's.
const play = (noTempo: boolean) =>
  ({ count: { seq: 1, startAt: Date.now() + 5000, bpm: 120, beats: 4, bars: 1, pickupBeats: 0 }, countBpm: 120, noTempo, press: () => {}, source: 'none' }) as unknown as SongPlay;

afterEach(cleanup);

describe('the count of a song with no tempo', () => {
  it('says so, and offers to set it', () => {
    const set = vi.fn();
    render(<CountCard play={play(true)} onSetTempo={set} />);
    expect(screen.getByText('No tempo yet, counting at 120')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Set the tempo' }));
    expect(set).toHaveBeenCalled();
  });
  it("is the song's own tempo otherwise", () => {
    render(<CountCard play={play(false)} onSetTempo={() => {}} />);
    expect(screen.getByText('Count-in · 120 BPM')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Set the tempo' })).toBeNull();
  });
  it('and Live readiness does not estimate from a length the song has not', () => {
    const lines = (durationSeconds: number | null) =>
      liveReadiness({ lyrics: 'Paper boats\nover the bay', durationSeconds } as never, null as never).checks.find((c) => c.key === 'lines')?.detail;
    expect(lines(null)).toBe('guessed');
    expect(lines(200)).toBe('estimated');
  });
});
