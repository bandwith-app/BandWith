import { describe, expect, it } from 'vitest';
import { waveformPeaks } from './audioDecode';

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
