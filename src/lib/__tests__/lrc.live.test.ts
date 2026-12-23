/**
 * An imported .lrc in Live (hub, 12-22): from the first line to the last, over a
 * tempo map, after a jump, and on a follower: each line lights at the file's moment
 * of the recording, LINE_LEAD_MS early like every other line.
 */
import { describe, expect, it } from 'vitest';
import { parseLrc, timingFromLineTimes } from '../lrc';
import { followContext, followFrame, posForLine } from '../followTempo';
import { barStarts, buildTimeline, LINE_LEAD_MS, parsePlayheadState, playheadAt, realign, startPlayhead, type PlayheadState } from '../playhead';
import { liveLines } from '../lineTiming';
import { meterOf } from '../meter';

// Made-up words, uneven times.
const AT = [3000, 7300, 12_150, 15_000, 21_480, 26_000, 33_700, 38_250];
const WORDS = ['Lanterns on the water', 'Counting every train', 'Hold the light', 'Till the morning', 'Silver ferries sleeping', 'Letters in the rain', 'Porch light on the river', 'Two more stops to go'];
const stamp = (ms: number) => `[00:${(ms / 1000).toFixed(2).padStart(5, '0')}]`;
const FILE = AT.map((ms, i) => `${stamp(ms)}${WORDS[i]}${i % 2 && i < 7 ? '\n' : ''}`).join('\n');

const BAR1 = 1000;
const SEGMENTS = [{ at: BAR1, bpm: 120 }, { at: 13_000, bpm: 92 }, { at: 24_000, bpm: 140 }];

function live(time: string, tempo: boolean) {
  const { lyrics, times } = parseLrc(FILE)!;
  const meter = meterOf(time);
  const map = tempo ? { segments: SEGMENTS } : null;
  const timing = timingFromLineTimes(times!, lyrics, { bpm: 120, meter, firstDownbeatMs: BAR1, tempo: map })!.timing;
  const tl = buildTimeline({ chart: null, lyrics, bpm: 120, timeSignature: time, lineTiming: timing, tempoMap: map ? { ...map, firstDownbeatMs: BAR1 } : null } as never)!;
  return { tl, ctx: followContext(tl, lyrics), lines: liveLines(lyrics) };
}
type L = ReturnType<typeof live>;
/** When each line lights, ms after `from`, looking every 10 ms. */
function lit({ tl, ctx, lines }: L, state: PlayheadState, from: number, ms: number, offset = 0) {
  const seen: Record<string, number> = {};
  for (let t = 0; t <= ms; t += 10) {
    const { line } = followFrame(ctx, playheadAt(tl, state, from + t, offset), state);
    const l = lines.find((x) => `${x.section}:${x.line}` === line);
    if (l) seen[l.text] ??= t;
  }
  return seen;
}

describe('an imported .lrc in Live', () => {
  for (const time of ['4/4', '3/4', '6/8'])
    for (const tempo of [false, true])
      it(`${time}${tempo ? ', the tempo changes twice' : ''}: from start to end, on the leader and on a follower`, () => {
        const song = live(time, tempo);
        const state = startPlayhead({ from: 'me', songId: 's', bpm: 120, startAt: 50_000 });
        const mine = lit(song, state, 50_000, 40_000);
        // A follower gets the state over the air; its clock is 1.7 s behind.
        const theirs = lit(song, parsePlayheadState(JSON.parse(JSON.stringify(state)))!, 48_300, 40_000, 1700);
        WORDS.forEach((w, i) => {
          expect(Math.abs(mine[w] - (AT[i] - BAR1 - LINE_LEAD_MS)), `${w}: ${mine[w]}`).toBeLessThanOrEqual(30);
          expect(theirs[w]).toBe(mine[w]);
        });
        expect(Object.keys(mine)).toEqual(WORDS);
      });

  it('a jump to a later line and back: the lines after it keep their distance in the recording', () => {
    const song = live('4/4', true);
    const start = startPlayhead({ from: 'me', songId: 's', bpm: 120, startAt: 0 });
    for (const [now, to] of [[5000, 4], [9000, 1]] as const) {
      const key = `${song.lines[to].section}:${song.lines[to].line}`;
      const bar = Math.floor(posForLine(song.ctx, key, 0)!);
      const jumped = realign(start, bar, now, song.tl);
      const got = lit(song, jumped, now, 25_000);
      const barAt = barStarts(song.tl, 120)[bar] + BAR1;
      for (let i = to + 1; i < WORDS.length && AT[i] - barAt < 24_000; i++) expect(Math.abs(got[WORDS[i]] - (AT[i] - barAt - LINE_LEAD_MS)), WORDS[i]).toBeLessThanOrEqual(30);
    }
  });
});
