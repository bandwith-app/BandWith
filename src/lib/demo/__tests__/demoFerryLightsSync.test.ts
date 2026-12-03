import { describe, it, expect } from 'vitest';
import { buildSeed } from '../seed';
import { validLineTiming } from '../../lineTiming';
import { meterOf } from '../../meter';
import { tempoMapFor } from '../../tempoMap';
import { timingFromTaps } from '../../syncLines';
import { buildTimeline } from '../../playhead';

/**
 * Live-ready songs, part 3 (docs/plans/live-ready-songs.md §5): the demo's
 * "Ferry Lights" has its lines synced, tapped along with its track (8 bars at
 * 120, then 8 at 92 from the tempo map; bar 1 at 1 s): every line on its bar.
 */
describe('demo: Ferry Lights is synced', () => {
  const song = buildSeed().songs.find((s) => s.title === 'Ferry Lights')!;

  it('its line timing is the taps on its track, through its tempo map', () => {
    const taps = [1000, 5000, 9000, 13000, 17000, 17000 + (8 * 60000) / 92, 17000 + (16 * 60000) / 92, 17000 + (24 * 60000) / 92];
    const clock = { bpm: song.bpm as number, meter: meterOf('4/4'), firstDownbeatMs: song.first_downbeat_ms as number, tempo: tempoMapFor(song.tempo_map, song.audio_url as string) };
    expect(song.line_timing).toEqual(timingFromTaps(song.lyrics as string, taps, clock));
    expect(validLineTiming(song.line_timing, song.lyrics as string)).not.toBeNull();
  });

  it('Live lays it out as tapped: verse 8 bars, chorus 8 bars, a line every 2 bars', () => {
    const tl = buildTimeline({ lyrics: song.lyrics as string, bpm: song.bpm as number, timeSignature: '4/4', lineTiming: song.line_timing, durationSeconds: song.duration_seconds as number })!;
    expect(tl.sections.map((s) => [s.label, s.start, s.length])).toEqual([
      ['Verse', 0, 8],
      ['Chorus', 8, 8],
    ]);
    expect(tl.lines).toEqual([0, 0, 2, 4, 6, 8, 8, 10, 12, 14]);
  });
});
