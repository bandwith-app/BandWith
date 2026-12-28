/** The walk's screens: the key stays at the gig, one Stop in practice, the part said once. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useSongFacts } from '@/app/components/dashboard/StageV2';
import { SongTransport } from '@/app/components/songs/reading/SongPlayParts';
import type { SongPlay } from '@/app/components/songs/reading/useSongPlay';
import type { Song } from '@/lib/services/songs';
import { TrackStrip, trackStripOn } from '../TrackStrip';

afterEach(cleanup);

const plan = { v: 1, file: 'sb://x', bpm: 96, bar1: 0.001, segments: [], from: 'ear', key: '', track: 1, click: 1, sections: [{ name: 'Verse 1', bars: 8, lines: [] }, { name: 'Chorus', bars: 8, lines: [] }], ok: { grid: true, sections: true, lyrics: true } };
const song = { id: 's', title: 'Night Ferry', time_signature: '4/4', track_plan: plan } as unknown as Song;
const timeline = { source: 'chart', bars: Array.from({ length: 16 }, (_, i) => ({ section: i < 8 ? 0 : 1, bar: i % 8, label: i < 8 ? 'Verse 1' : 'Chorus', meter: { num: 4 } })), sections: [{ label: 'Verse 1', start: 0, length: 8 }] };
const play = { phase: 'playing', source: 'track', timeline, clock: () => ({ at: 6, of: 40 }), barNow: () => 2, stop: vi.fn(), toBar: vi.fn() } as unknown as SongPlay;

describe('at the gig, a song with a set-up track', () => {
  const Line = ({ part }: { part?: string[] | null }) => <>{useSongFacts({ key: 'C', bpm: 96 }, 'C', 0, 'Count-in · 96 BPM', part).facts?.said}</>;
  it('keeps the key while it plays, before the part', () => {
    const { container, rerender } = render(<Line />);
    expect(container.textContent).toBe('C · Count-in · 96 BPM');
    rerender(<Line part={['Verse 1', 'Chorus in 6 bars']} />);
    expect(container.textContent).toBe('C · Verse 1 · Chorus in 6 bars');
  });
});

describe('in practice, the black strip and the bar below', () => {
  it('one Stop only: the bar’s; the strip has none (pause is the page’s button)', () => {
    render(<><TrackStrip song={song} play={play} /><SongTransport play={play} partAbove={trackStripOn(song, play)} /></>);
    expect(screen.queryByRole('button', { name: 'Stop here' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Stop/ })).toHaveLength(1);
  });
  it('the part is written once: the strip says it, the bar says the bar', () => {
    const { container } = render(<><TrackStrip song={song} play={play} /><SongTransport play={play} partAbove={trackStripOn(song, play)} /></>);
    expect(container.querySelector('[data-song-place]')!.textContent).toBe('Bar 3');
  });
});
