import { describe, expect, it } from 'vitest';
import { regiaCueOf } from '../useRegiaCue';
import { startPlayhead } from '@/lib/playhead';
import { audioKey } from '@/lib/tempoMap';

// 4/4 at 120: a bar is 2 s.
const chart = { v: 1 as const, source: 'ireal' as const, title: 'x', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }] }] };
const songs = [
  { id: 'r1', bpm: 120, chart, firstDownbeatMs: 1_200 },
  { id: 'r2', bpm: 90, lyrics: '# Verse\nOne line' },
];

describe('the Regia cue from the shared playhead (live v2)', () => {
  it("bar 1 of the song is the track's first downbeat: position 0 plays that much earlier, in both clocks", () => {
    const head = startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: 100_000 });
    // The leader's clock is 250 ms ahead of mine.
    expect(regiaCueOf(head, 250, songs)).toEqual({ songId: 'r1', zeroAt: 100_000 - 250 - 1_200, leaderZeroAt: 100_000 - 1_200, clock: 'leader-phone' });
  });

  it('a song with no "first downbeat at": the file starts on bar 1', () => {
    const head = startPlayhead({ from: 'leader-phone', songId: 'r2', bpm: 90, startAt: 5_000 });
    expect(regiaCueOf(head, 0, songs)?.zeroAt).toBe(5_000);
  });

  it('stopped, another song, a song not in the list: none', () => {
    const head = startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: 0 });
    expect(regiaCueOf({ ...head, on: false }, 0, songs)).toBeNull();
    expect(regiaCueOf({ ...head, songId: 'r9' }, 0, songs)).toBeNull();
    expect(regiaCueOf(null, 0, songs)).toBeNull();
  });

  it('arranged (S3): the recording can\'t be cut, so the Regia plays no file; with a backing track the band keeps the recording\'s order', () => {
    const two = { ...chart, sections: [{ label: 'Verse', bars: [{ chords: ['C'] }] }, { label: 'Chorus', bars: [{ chords: ['G'] }] }] };
    const short = { v: 1, order: [{ at: 1, label: 'Chorus' }] };
    const head = startPlayhead({ from: 'leader-phone', songId: 'a1', bpm: 120, startAt: 10_000 });
    expect(regiaCueOf(head, 0, [{ id: 'a1', bpm: 120, chart: two, setlistArrangement: short }])).toBeNull();
    expect(regiaCueOf(head, 0, [{ id: 'a1', bpm: 120, chart: two, arrangement: short, backingTrack: true }])?.zeroAt).toBe(10_000);
    // The gig plays it as written: the file plays.
    expect(regiaCueOf(head, 0, [{ id: 'a1', bpm: 120, chart: two, arrangement: short, setlistArrangement: { v: 1, full: true } }])?.zeroAt).toBe(10_000);
  });

  it('a track with a tempo map (part T): Sync here on bar 3 seeks to where bar 3 is in the track, not at one BPM', () => {
    const url = 'https://cdn.example.com/b1/r1.mp3';
    // Bar 1 at 120 (2 s), then the track slows to 60 (bars of 4 s).
    const tempoMap = { v: 1, audio: audioKey(url), source: 'click', segments: [{ at: 0, bpm: 120 }, { at: 2_000, bpm: 60 }] };
    const head = { ...startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: 50_000 }), bar: 2 };
    const song = { id: 'r1', bpm: 120, chart, audio: url, tempoMap };
    expect(regiaCueOf(head, 0, [song])?.zeroAt).toBe(50_000 - 6_000);
    // Another file than the one the map was made from: one BPM, as before.
    expect(regiaCueOf(head, 0, [{ ...song, audio: 'https://cdn.example.com/b1/new.mp3' }])?.zeroAt).toBe(50_000 - 4_000);
  });
});
