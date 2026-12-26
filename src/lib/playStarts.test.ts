/**
 * Where a song starts in Live, today (1.1.0) and now, on every combination a band can have (12-26): the count,
 * bar 1 and the file. Only one may change: a recording whose part before bar 1 is longer than the count, played by
 * the app, whose first seconds were never heard.
 */
import { describe, expect, it } from 'vitest';
import { COUNTIN_LEAD_MS, countInPlan } from './countIn';
import { meterOf } from './meter';
import { audioStart, planPlay } from './playSequence';

const NOW = 50_000;
const BEAT = 500; // 120 BPM
const BAR = 4 * BEAT;

const cases: { name: string; count: number; bar1: number | null; backing: boolean; map: boolean; pickup: number; regia: boolean }[] = [];
for (const count of [0, 1, 2])
  for (const bar1 of [null, 800, BAR + 1_000, 4 * BAR])
    for (const backing of [false, true])
      for (const map of [false, true])
        for (const pickup of [0, 1])
          for (const regia of [false, true]) cases.push({ name: `count ${count}, bar 1 ${bar1 ?? 'not set'}, ${backing ? 'backing track' : 'recording'}${map ? ', map' : ''}${pickup ? ', pickup' : ''}, ${regia ? 'the app plays the file' : 'the band alone'}`, count, bar1, backing, map, pickup, regia });

/** What 1.1.0 does (playSequence.ts at 1.1.0), written out. */
function before(c: (typeof cases)[number]) {
  const beat = c.map ? 600 : BEAT; // the map starts at 100
  const inTrack = c.count === 0 && c.backing;
  const countAt = NOW + COUNTIN_LEAD_MS;
  const bar1At = countAt + (inTrack ? (c.bar1 ?? 0) : (c.count === 2 ? 2 : 1) * 4 * beat);
  const zeroAt = bar1At - (c.bar1 ?? 0);
  return { counted: !inTrack, countAt, bar1At, lost: Math.max(0, NOW - zeroAt) };
}
function now(c: (typeof cases)[number]) {
  const p = planPlay({
    from: 'l',
    song: { id: 'r1', bpm: 120, meter: meterOf('4/4'), countInBars: c.count, pickupBeats: c.pickup, audio: true, backingTrack: c.backing, firstDownbeatMs: c.bar1, countInBpm: c.map ? 100 : null, fileFromTop: c.regia },
    style: 'down',
    now: NOW,
  });
  // The words, the chords and the count end together, always.
  expect(p.playhead.startAt).toBe(p.bar1At);
  if (p.countIn.on) expect(p.countIn.startAt + countInPlan(p.countIn).endAt).toBe(p.bar1At);
  expect(p.audio!.zeroAt).toBe(p.bar1At - (c.bar1 ?? 0));
  return { counted: p.countIn.on, countAt: p.countIn.startAt, bar1At: p.bar1At, lost: audioStart(p.audio!.zeroAt, NOW).seekMs };
}

describe('where a song starts in Live: before and now', () => {
  it('changes only where the start of the recording was cut', () => {
    const changed = cases.filter((c) => JSON.stringify(before(c)) !== JSON.stringify(now(c)));
    // 4 bars before bar 1, played by the app, the count not in the track: one bar, two bars, or none said (then one).
    for (const c of changed) expect(c).toMatchObject({ regia: true, bar1: 4 * BAR });
    expect(changed.some((c) => c.count === 0 && c.backing)).toBe(false);
    for (const c of changed) {
      expect(before(c).lost, c.name).toBeGreaterThan(250);
      expect(now(c).lost, c.name).toBe(0);
    }
    // And every one that was cut is among them.
    expect(changed).toEqual(cases.filter((c) => c.regia && before(c).lost > 250));
    // Only the count that is in the track is as before.
    expect(new Set(changed.map((c) => `${c.count}${c.map ? ' map' : ''}`))).toEqual(new Set(['0', '0 map', '1', '1 map', '2', '2 map']));
  });

  it('the count falls on the bars before bar 1, over the recording', () => {
    const p = planPlay({ from: 'l', song: { id: 'r1', bpm: 120, meter: meterOf('4/4'), countInBars: 1, audio: true, firstDownbeatMs: 16_000, fileFromTop: true }, style: 'down', now: NOW });
    expect(p.audio!.zeroAt).toBe(NOW + COUNTIN_LEAD_MS);
    expect(p.countIn.startAt).toBe(p.audio!.zeroAt + 16_000 - BAR);
  });
});
