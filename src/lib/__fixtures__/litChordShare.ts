/**
 * How much of a song has a chord lit, as Live plays it (test support for
 * docs/plans/live-ready-songs.md §8, the same measure as the Dec 2 study):
 * the song through buildTimeline → followContext → buildChordSync, then the
 * share of ticks covered by a chord event, over the whole song and over the
 * time a sung line (words, not a row of chords) is the line on screen.
 */
import { buildChordSync } from '../chordSync';
import { followContext } from '../followTempo';
import { chordRow, parseLyrics } from '../lyrics';
import { buildTimeline } from '../playhead';
import type { FixtureSong } from './liveReadySongs';

const covered = (spans: [number, number][], events: { tick: number; end: number }[]) => {
  let lit = 0;
  for (const [a, b] of spans) {
    let cur = a;
    for (const e of events) {
      const x = Math.max(cur, e.tick);
      const y = Math.min(b, e.end);
      if (y > x) {
        lit += y - x;
        cur = y;
      }
    }
  }
  return lit;
};

export function litChordShare(song: FixtureSong): { overall: number; singing: number } {
  const tl = buildTimeline({ chart: song.chart, lyrics: song.lyrics, bpm: song.bpm, timeSignature: song.timeSignature, durationSeconds: song.durationSeconds, lineTiming: song.lineTiming })!;
  const ctx = followContext(tl, song.lyrics);
  const sync = buildChordSync(ctx, song.chart, song.lyrics);
  const events = [...sync.chart, ...sync.lyric].sort((a, b) => a.tick - b.tick);
  const total = sync.ticksAt[sync.ticksAt.length - 1];
  const toTick = (pos: number) => {
    const b = Math.min(Math.floor(pos + 1e-9), sync.ticksAt.length - 2);
    return sync.ticksAt[b] + (pos - b) * (sync.ticksAt[b + 1] - sync.ticksAt[b]);
  };
  const sections = parseLyrics(song.lyrics);
  // A sung line is on screen from its cue to the next cue (or its section's end).
  const singing: [number, number][] = [];
  tl.cues.forEach((q, i) => {
    const l = ctx.lines[q.line];
    const raw = sections[l.section]?.lines[l.line] ?? '';
    if (chordRow(raw) || /^\s*♪/.test(raw)) return;
    const sec = tl.sections.find((s) => s.start <= q.at + 1e-9 && q.at < s.start + s.length - 1e-9);
    const end = Math.min(i + 1 < tl.cues.length ? tl.cues[i + 1].at : tl.bars.length, sec ? sec.start + sec.length : tl.bars.length);
    if (end > q.at) singing.push([toTick(q.at), toTick(end)]);
  });
  const singTotal = singing.reduce((n, [a, b]) => n + (b - a), 0);
  return {
    overall: total ? covered([[0, total]], events) / total : 0,
    singing: singTotal ? covered(singing, events) / singTotal : 0,
  };
}
