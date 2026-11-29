import { describe, expect, it } from 'vitest';
import { beatTimes, waveformPeaks } from './audioDecode';

describe('the review screen\'s waveform (part T4)', () => {
  it('one peak per bucket, 0…1 of the loudest', () => {
    const s = new Float32Array(1000);
    s[10] = 0.5;
    s[510] = -1;
    expect(Array.from(waveformPeaks(s, 2))).toEqual([0.5, 1]);
  });
  it('silence is flat; fewer samples than buckets is fine', () => {
    expect(Array.from(waveformPeaks(new Float32Array(4), 2))).toEqual([0, 0]);
    expect(waveformPeaks(new Float32Array(3), 10)).toHaveLength(10);
  });
});

describe('the beats the map plays, for the preview click and the ticks', () => {
  it('from bar 1, every beat, the bars marked', () => {
    const seg = [{ at: 0, bpm: 120 }, { at: 4000, bpm: 60 }];
    const beats = beatTimes(seg, 0, 4, 7000);
    expect(beats.map((b) => b.at)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 7000]);
    expect(beats.filter((b) => b.bar).map((b) => b.at)).toEqual([0, 2000, 4000]);
  });
  it('none with no map', () => {
    expect(beatTimes([], 0, 4, 1000)).toEqual([]);
  });
});
