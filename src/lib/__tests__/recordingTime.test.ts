/** The tempo and bar 1 of a recording: in words, changed by hand, saved with the song (12-26). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/lib/services/songs';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ row: {} as Row, updates: [] as Row[] }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.row, error: null }) }) }),
      update: (changes: Row) => {
        const at: { v?: unknown } = {};
        const write = () => {
          db.updates.push(changes);
          if (at.v !== undefined && db.row.updated_at !== at.v) return { data: [], error: null };
          db.row = { ...db.row, ...changes, updated_at: `${db.row.updated_at}+` };
          return { data: [{ id: 's1', updated_at: db.row.updated_at }], error: null };
        };
        const q = {
          eq: (c: string, v: unknown) => (c === 'updated_at' && (at.v = v), q),
          is: () => q,
          select: async () => write(),
          then: (ok: (r: unknown) => void) => ok(write()),
        };
        return q;
      },
    }),
  },
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn(async () => {}) }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), removeSongFiles: vi.fn(async () => {}) }));

import { saveSongDraft } from '@/lib/songDraftSave';
import { changedFields, clockOn, countedWith, draftOf, frontFile, mergeWithTheirs, timesWithFiles, type SongDraft } from '@/lib/songDraft';
import { keptEditOf } from '@/lib/songEditorDraft';
import { countedOtherwise, sameBpm, scaledTime, shortChanges, startsAsSaid, tempoLines, timeColumns, timeKey, timeOf, withChange, withLine, withoutLine, withoutShort, type DraftClock } from '@/lib/songClock';
import { audioKey, bpmAt, firstBarBpm, msForBeats, tempoMapFor } from '@/lib/tempoMap';
import { tapsPlacedAgain } from '@/lib/lrc';
import { tappedElsewhere, asLineTiming, lyricsHash } from '@/lib/lineTiming';
import { msOfTicks } from '@/lib/syncLines';
import { meterOf } from '@/lib/meter';

const OLD = 'sb://song-files/b1/ferry.mp3';
const NEW = 'sb://song-files/b1/ferry-2.mp3';
const WORDS = '[Verse]\nFerry lights on the Hudson\nHalf the skyline in the rain';
const song = (over: Row = {}): Song => ({ id: 's1', band_id: 'b1', title: 'Ferry Lights', status: 'ready', lyrics: WORDS, bpm: 120, time_signature: '4/4', count_in_bars: 1, audio_url: OLD, updated_at: 't1', ...over }) as unknown as Song;
const clock = (over: Partial<DraftClock> = {}): DraftClock => ({ on: OLD, source: 'audio', segments: [{ at: 0, bpm: 117.4 }], bar1: 2_040, was: timeKey({}), ...over });
const taps = (over: Row = {}) => ({ v: 1, hash: lyricsHash(WORDS), at: [0, 16], mode: 'tap', ...over });
const picked = (name = 'take.m4a') => new File(['1234'], name);

beforeEach(() => {
  db.updates = [];
  db.row = { ...song() } as unknown as Row;
});

describe('in words', () => {
  it('a click track’s map with a segment for every breath of it is one tempo, or a few', () => {
    const breath = Array.from({ length: 204 }, (_, i) => ({ at: i * 1000, bpm: 118 + Math.sin(i) * 1.4 }));
    expect(tempoLines(breath)).toMatchObject([{ bpm: 118, from: 0, count: 204 }]);
    const two = [...breath, ...Array.from({ length: 60 }, (_, i) => ({ at: 204_000 + i * 1000, bpm: 128 + (i % 2) * 0.4 }))];
    expect(tempoLines(two).map((l) => [Math.round(l.at / 1000), l.bpm])).toEqual([[0, 118], [204, 128]]);
  });

  it('a slowing last bar, or a fermata, is not a tempo of its own', () => {
    expect(tempoLines([{ at: 0, bpm: 90 }, { at: 60_000, bpm: 70 }, { at: 62_000, bpm: 90 }]).map((l) => l.bpm)).toEqual([90]);
  });

  it('two gaps in a row are a stop, however long; the same counted double or half', () => {
    // 120, two beats of 2.5 s, 100.
    const map = [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 24 }, { at: 35_000, bpm: 100 }];
    for (const [by, want] of [[1, [120, 100]], [2, [240, 200]], [0.5, [60, 50]]] as const)
      expect(tempoLines(map.map((s) => ({ ...s, bpm: s.bpm * by }))).map((l) => l.bpm)).toEqual(want);
    // And one it opens with.
    expect(tempoLines([{ at: 0, bpm: 24 }, { at: 5_000, bpm: 120 }])).toMatchObject([{ at: 0, bpm: 120 }]);
    // A slow part is one.
    expect(tempoLines([{ at: 0, bpm: 120 }, { at: 30_000, bpm: 40 }, { at: 42_000, bpm: 120 }]).map((l) => l.bpm)).toEqual([120, 40, 120]);
  });

  it('a band that settles on its tempo in the first bars has no change; an intro of its own has one', () => {
    expect(tempoLines([{ at: 100, bpm: 63 }, { at: 5_800, bpm: 60 }])).toMatchObject([{ at: 100, bpm: 60, from: 0, count: 2 }]);
    expect(tempoLines([{ at: 100, bpm: 63 }, { at: 15_000, bpm: 60 }]).map((l) => l.bpm)).toEqual([63, 60]);
    expect(tempoLines([{ at: 0, bpm: 60 }, { at: 8_000, bpm: 120 }]).map((l) => l.bpm)).toEqual([60, 120]);
  });

  it('what is before bar 1 (the count) is left out', () => {
    expect(tempoLines([{ at: 0, bpm: 60 }, { at: 8_000, bpm: 120 }], 8_000)).toMatchObject([{ at: 8_000, bpm: 120 }]);
  });
});

describe('changed by hand', () => {
  const map = [{ at: 0, bpm: 118 }, { at: 30_000, bpm: 119 }, { at: 92_000, bpm: 128 }];
  it('one line changes, the others stay as they are stored', () => {
    const lines = tempoLines(map);
    expect(withLine(map, lines, 1, { bpm: 130 })).toEqual([map[0], map[1], { at: 92_000, bpm: 130 }]);
    expect(withLine(map, lines, 1, { at: 94_000 })).toEqual([map[0], map[1], { at: 94_000, bpm: 128 }]);
    expect(withoutLine(map, lines, 1)).toEqual([map[0], map[1]]);
  });
  it('the first change on a song with one BPM keeps it until there', () => {
    expect(withChange([], [], 118, 92_000, 128)).toEqual([{ at: 0, bpm: 118 }, { at: 92_000, bpm: 128 }]);
  });
  describe('what the list says first is what is counted in', () => {
    const beats = (segments: { at: number; bpm: number }[], bar1: number) => Array.from({ length: 60 }, (_, n) => msForBeats(segments, bar1, n));
    /** Songs that open on another tempo than their first line's, and their bar 1. */
    const opens: [{ at: number; bpm: number }[], number][] = [
      [[{ at: 300, bpm: 110 }, { at: 2_481.8, bpm: 116 }], 300],
      [[{ at: 300, bpm: 126 }, { at: 1_728.6, bpm: 116 }], 300.4],
      [[{ at: 0, bpm: 70 }, { at: 2_571.4, bpm: 120 }], 0],
      [[{ at: 0, bpm: 30 }, { at: 2_000, bpm: 120 }], 0],
      [[{ at: 0, bpm: 117.4 }, { at: 30_000, bpm: 118.8 }], 1_022],
    ];
    it('on every phone, which read the tempo at bar 1; every beat stays where it was heard', () => {
      for (const [segments, bar1] of opens) {
        const time = { segments, source: 'audio' as const, bar1 };
        const [line] = tempoLines(segments, bar1);
        const got = startsAsSaid(time);
        const row = timeColumns(got, 'take.mp3');
        expect(firstBarBpm({ bpm: line.bpm, tempoMap: row.tempo_map, audio: 'take.mp3', firstDownbeatMs: row.first_downbeat_ms }, { marks: true })).toBe(line.bpm);
        expect(tempoLines(got.segments, bar1).map((l) => l.bpm)).toEqual(tempoLines(segments, bar1).map((l) => l.bpm));
        expect(shortChanges(got.segments, tempoLines(got.segments, bar1), bar1)).toHaveLength(shortChanges(segments, tempoLines(segments, bar1), bar1).length);
        const was = beats(segments, bar1);
        beats(got.segments, bar1).forEach((ms, n) => expect(Math.abs(ms - was[n]), `${bar1} beat ${n}`).toBeLessThan(1));
        expect(startsAsSaid(got)).toBe(got);
      }
    });
    it('its first line changed by hand takes the count before bar 1 along', () => {
      const got = startsAsSaid({ segments: [{ at: 0, bpm: 117.4 }, { at: 30_000, bpm: 118.8 }], source: 'audio', bar1: 1_022 });
      const slower = withLine(got.segments, tempoLines(got.segments, 1_022), 0, { bpm: 104 });
      expect(slower.map((s) => s.bpm)).toEqual([104]);
    });
    it('bar 1 moved away and back leaves nothing behind', () => {
      const time = { segments: opens[0][0].map((s) => ({ ...s })), source: 'audio' as const, bar1: 300 };
      const there = startsAsSaid({ ...startsAsSaid(time), bar1: 845 });
      expect(Math.round(bpmAt(there.segments, 845)!)).toBe(tempoLines(time.segments, 845)[0].bpm);
      expect(startsAsSaid({ ...there, bar1: 20_000 }).segments).toEqual(time.segments);
      expect(startsAsSaid({ ...there, bar1: 300 })).toEqual(startsAsSaid(time));
    });
    it('a song that starts as its list says is left alone', () => {
      for (const segments of [[], [{ at: 0, bpm: 118.2 }], [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 24 }, { at: 35_000, bpm: 120 }]]) {
        const time = { segments, source: 'click' as const, bar1: 500 };
        expect(startsAsSaid(time)).toBe(time);
      }
    });
  });

  describe('what the list doesn’t say stays', () => {
    /** A beat of the map there: how far the nearest one is (ms). */
    const beatNear = (segments: { at: number; bpm: number }[], ms: number) => {
      let off = Infinity;
      for (let n = 0; n < 2000; n++) {
        const d = msForBeats(segments, 0, n) - ms;
        off = Math.abs(d) < Math.abs(off) ? d : off;
        if (d > 0) break;
      }
      return off;
    };
    const stop = [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 24 }, { at: 35_000, bpm: 120 }];
    it('a stop inside a line changed by hand: it ends when it did, and the beat after it is where it was', () => {
      const lines = tempoLines(stop);
      expect(lines.map((l) => l.bpm)).toEqual([120]);
      for (const bpm of [121, 118, 124, 60, 97, 240]) {
        const got = withLine(stop, lines, 0, { bpm });
        expect(got).toHaveLength(3);
        expect([got[0], got[2]]).toEqual([{ at: 0, bpm }, { at: 35_000, bpm }]);
        expect(Math.abs(got[1].at - 30_000)).toBeLessThanOrEqual(60_000 / bpm);
        expect(Math.abs(beatNear(got, 35_000)), `${bpm}`).toBeLessThan(1);
        expect(tempoLines(got).map((l) => l.bpm)).toEqual([bpm]);
      }
    });
    it('the opening a band finds its feet in too, and the count before bar 1', () => {
      const opens = [{ at: 0, bpm: 126 }, { at: 8_000, bpm: 120 }];
      expect(withLine(opens, tempoLines(opens), 0, { bpm: 121 })).toEqual([opens[0], { at: 8_000, bpm: 121 }]);
      const count = [{ at: 0, bpm: 60 }, { at: 8_000, bpm: 120 }];
      expect(withLine(count, tempoLines(count, 8_000), 0, { bpm: 121 })).toEqual([count[0], { at: 8_000, bpm: 121 }]);
    });
    it('a line moved, taken away or added beside a stop: the stop doesn’t grow, shrink or go', () => {
      const map = [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 24 }, { at: 35_000, bpm: 100 }];
      const lines = tempoLines(map);
      expect(lines.map((l) => l.bpm)).toEqual([120, 100]);
      expect(withoutLine(map, lines, 1)).toEqual([map[0], map[1], { at: 35_000, bpm: 120 }]);
      expect(withLine(map, lines, 1, { at: 40_000 })).toEqual([map[0], map[1], { at: 35_000, bpm: 120 }, { at: 40_000, bpm: 100 }]);
      const sooner = withLine(map, lines, 1, { at: 24_000 });
      expect(sooner.map((s) => Math.round(s.bpm))).toEqual([120, 100, 24, 100]);
      expect(sooner[3].at).toBe(35_000);
      const added = withChange(stop, tempoLines(stop), 120, 24_000, 100);
      expect(added.map((s) => Math.round(s.bpm))).toEqual([120, 100, 24, 100]);
      expect(tempoLines(added).map((l) => l.bpm)).toEqual([120, 100]);
    });
    it('what is too short for a line is said beside them, and can go', () => {
      const steady = [{ at: 0, bpm: 120 }];
      let map = withChange(steady, tempoLines(steady), 120, 60_000, 90);
      map = withChange(map, tempoLines(map), 120, 62_000, 120);
      expect(tempoLines(map)).toHaveLength(1);
      const [short, ...more] = shortChanges(map, tempoLines(map));
      expect(more).toEqual([]);
      expect(short).toMatchObject({ at: 60_000, bpm: 90 });
      const gone = withoutShort(map, tempoLines(map), short);
      expect(gone.every((s) => s.bpm === 120)).toBe(true);
      expect(shortChanges(gone, tempoLines(gone))).toEqual([]);

      const near = [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 90 }, { at: 90_000, bpm: 140 }];
      const moved = withLine(near, tempoLines(near), 1, { at: 87_000 });
      expect(tempoLines(moved).map((l) => l.bpm)).toEqual([120, 140]);
      expect(shortChanges(moved, tempoLines(moved))).toMatchObject([{ at: 87_000, bpm: 90 }]);
      const without = withoutShort(moved, tempoLines(moved), shortChanges(moved, tempoLines(moved))[0]);
      expect(tempoLines(without).map((l) => [l.at, l.bpm])).toEqual([[0, 120], [90_000, 140]]);
      expect(shortChanges(without, tempoLines(without))).toEqual([]);
    });
    it('the opening too: without it the song starts with its line; the count before bar 1 isn’t one', () => {
      const opens = [{ at: 0, bpm: 126 }, { at: 8_000, bpm: 120 }];
      const [short] = shortChanges(opens, tempoLines(opens));
      expect(short).toMatchObject({ at: 0, bpm: 126 });
      const without = withoutShort(opens, tempoLines(opens), short);
      expect(tempoLines(without).map((l) => [l.at, l.bpm])).toEqual([[0, 120]]);
      expect(shortChanges(without, tempoLines(without))).toEqual([]);
      expect(Math.abs(msForBeats(without, 0, 16) - msForBeats(opens, 0, 17))).toBeLessThan(1);
      const count = [{ at: 0, bpm: 60 }, { at: 8_000, bpm: 120 }];
      expect(shortChanges(count, tempoLines(count, 8_000), 8_000)).toEqual([]);
    });
    it('taken away, every beat after it stays where it was, wherever it is and however long', () => {
      for (const [bpm, was, from, ms, bar1] of [[120, 30, 60_000, 3_000, 0], [120, 30, 60_000, 3_200, 700], [97, 41, 33_333, 2_900, 250], [140, 20, 2_000, 5_000, 1_900], [88, 150, 41_000, 3_700, 0], [120, 100, 0, 3_300, 0]]) {
        const map = [...(from ? [{ at: 0, bpm }] : []), { at: from, bpm: was }, { at: from + ms, bpm }, { at: 100_000, bpm: bpm + 20 }];
        const lines = tempoLines(map, bar1);
        const [short, ...more] = shortChanges(map, lines, bar1);
        expect(more).toEqual([]);
        const got = withoutShort(map, lines, short, bar1);
        const name = `${bpm} ${was} ${ms}`;
        expect(shortChanges(got, tempoLines(got, bar1), bar1), name).toEqual([]);
        expect(tempoLines(got, bar1).map((l) => [l.at, l.bpm]), name).toEqual([[0, bpm], [100_000, bpm + 20]]);
        for (let n = 150; n < 400; n += 40) {
          const at = msForBeats(map, bar1, n);
          expect(at).toBeGreaterThan(60_000);
          let near = Infinity;
          for (let k = n - 40; k < n + 40; k++) near = Math.min(near, Math.abs(msForBeats(got, bar1, k) - at));
          expect(near, `${name} beat ${n}`).toBeLessThan(2);
        }
      }
    });
    it('two in a row, at two tempos, are said one by one, and go one by one', () => {
      const map = [{ at: 0, bpm: 120 }, { at: 30_000, bpm: 90 }, { at: 32_000, bpm: 60 }, { at: 32_800, bpm: 61 }, { at: 34_000, bpm: 120 }];
      const rows = shortChanges(map, tempoLines(map));
      expect(rows).toMatchObject([{ at: 30_000, bpm: 90, count: 1 }, { at: 32_000, bpm: 61, count: 2 }]);
      const one = withoutShort(map, tempoLines(map), rows[1]);
      expect(shortChanges(one, tempoLines(one))).toMatchObject([{ at: 30_000, bpm: 90 }]);
      const none = withoutShort(one, tempoLines(one), shortChanges(one, tempoLines(one))[0]);
      expect(shortChanges(none, tempoLines(none))).toEqual([]);
      expect(tempoLines(none).map((l) => l.bpm)).toEqual([120]);
    });
    it('a time written by hand inside a stop is taken as written', () => {
      const lines = tempoLines(stop);
      expect(withChange(stop, lines, 120, 30_000, 100)).toEqual([stop[0], { at: 30_000, bpm: 100 }]);
      expect(withChange(stop, lines, 120, 32_000, 100)).toEqual([stop[0], stop[1], { at: 32_000, bpm: 100 }]);
    });
    it('a stop never comes so near the tempo beside it that the next edit takes it away', () => {
      let map = [{ at: 0, bpm: 73 }, { at: 40_000, bpm: 54 }, { at: 41_121, bpm: 73 }];
      for (const bpm of [71, 73]) map = withLine(map, tempoLines(map), 0, { bpm });
      expect(map).toHaveLength(3);
      expect(shortChanges(map, tempoLines(map))).toHaveLength(1);
      let n = 7;
      const any = (a: number, b: number) => Math.round(a + ((n = (n * 48271) % 2147483647) / 2147483647) * (b - a));
      for (let round = 0; round < 3_000; round++) {
        const one = any(70, 180);
        const its = any(25, 50);
        let now = [{ at: 0, bpm: one }, { at: 40_000, bpm: its }, { at: 40_000 + any(60_000 / its, 120_000 / its), bpm: one }];
        const say = JSON.stringify(now);
        if (tempoLines(now).length > 1) continue;
        for (const bpm of [any(60, 200), any(60, 200), one]) now = withLine(now, tempoLines(now), 0, { bpm });
        expect(shortChanges(now, tempoLines(now)), say).toHaveLength(1);
      }
    });
    it('whatever the map, the other lines are as they were, and every stop ends when it did', () => {
      let n = 11;
      const any = (a: number, b: number) => a + ((n = (n * 48271) % 2147483647) / 2147483647) * (b - a);
      const beatsTo = (segments: { at: number; bpm: number }[], ms: number) =>
        segments.reduce((sum, s, k) => sum + (Math.max(0, Math.min(ms, segments[k + 1]?.at ?? Infinity) - s.at) * s.bpm) / 60_000, 0);
      let ends = 0;
      let off = 0;
      for (let round = 0; round < 3_000; round++) {
        let ms = 0;
        const map = Array.from({ length: 1 + Math.floor(any(0, 8)) }, (_, i) => {
          const s = { at: ms, bpm: Math.round(i % 2 ? any(20, 60) : any(80, 180)) };
          ms += Math.round(i % 2 ? any(500, 7_000) : any(3_000, 60_000));
          return s;
        });
        const lines = tempoLines(map);
        const i = Math.floor(any(0, lines.length));
        const say = JSON.stringify({ map, i });
        // Nothing changed: nothing is.
        expect(withLine(map, lines, i, {}), say).toEqual(map);
        const bpm = Math.round(any(80, 180));
        const got = withLine(map, lines, i, { bpm });
        expect(got.every((s, k) => s.bpm >= 20 && s.bpm <= 400 && (!k || s.at > got[k - 1].at)), say).toBe(true);
        const said = new Set(lines.flatMap((l) => l.own));
        map.forEach((s, k) => {
          if (k && said.has(k) && !said.has(k - 1)) {
            // (There, or going on at the same tempo from the stop itself.)
            expect(got.some((x) => x.at === s.at) || got.filter((x) => x.at < s.at).pop()?.bpm === bpm, `${say} ${s.at}`).toBe(true);
            const by = beatsTo(got, s.at) - beatsTo(map, s.at);
            ends++;
            if (Math.abs(by - Math.round(by)) > 0.02) off++;
          }
          if (said.has(k) && !lines[i].own.includes(k)) expect(got, say).toContainEqual(s);
        });
      }
      // The beat after a stop falls where it fell, but for the few stops too short to give a part of a beat.
      expect(ends).toBeGreaterThan(3_000);
      expect(off / ends).toBeLessThan(0.02);
    });
  });
  it('÷2 and ×2 count the same beats: the click stays on them', () => {
    const half = scaledTime({ segments: map, source: 'click', bar1: 500 }, 0.5)!;
    expect(msForBeats(half.segments, 500, 100)).toBeCloseTo(msForBeats(map, 500, 200), 3);
    expect(half.bar1).toBe(500);
    expect(scaledTime({ segments: [{ at: 0, bpm: 30 }], source: 'tap', bar1: null }, 0.5)).toBeNull();
  });
});

describe('Half and Double: the BPM and the recording’s tempo go together', () => {
  const at = (...lines: [number, number][]) => {
    let ms = 0;
    return lines.map(([bpm, lasts]) => {
      const s = { at: ms, bpm };
      ms += lasts;
      return s;
    });
  };
  it('a stop too slow to be halved doesn’t hold the song back, and the bars after it stay where they were', () => {
    // One beat of 2.5 s after a whole number of them; then between two of the new ones; then two beats.
    // `some`: beats more than 3 s apart can't be written, so those in the stop, or the one right after it, are not exact.
    for (const [before, stop, bpm, some] of [[30_000, 2_500, 24, 1], [30_500, 2_500, 24, 0], [30_000, 5_000, 24, 2], [30_500, 3_750, 32, 1], [30_123, 2_900, 21, 1]]) {
      const map = at([120, before], [bpm, stop], [100, 60_000]);
      const got = countedOtherwise(120, { segments: map, source: 'audio', bar1: 0 }, 0.5);
      if ('cant' in got) throw new Error('refused');
      expect(got.bpm).toBe(60);
      const its = got.time.segments;
      expect(its.every((s) => s.bpm >= 20 && s.bpm <= 400)).toBe(true);
      expect(tempoLines(its).map((l) => l.bpm)).toEqual([60, 50]);
      const off = Array.from({ length: 70 }, (_, beat) => msForBeats(its, 0, beat) - msForBeats(map, 0, beat * 2)).filter((ms) => Math.abs(ms) > 2);
      expect(off.length, `${before}, ${stop}: ${off}`).toBe(some);
    }
  });
  it('there and back is where it was: the BPM is the recording’s, never one off', () => {
    for (let bpm = 80; bpm <= 240; bpm++) {
      const half = countedOtherwise(bpm, { segments: [{ at: 0, bpm }], source: 'audio', bar1: 0 }, 0.5);
      if ('cant' in half) throw new Error('refused');
      expect(countedOtherwise(half.bpm, half.time, 2)).toMatchObject({ bpm, time: { segments: [{ at: 0, bpm }] } });
    }
  });
  it('there and back with a second tempo so near that, halved, they are one line', () => {
    const two = [{ at: 0, bpm: 104 }, { at: 40_000, bpm: 107 }];
    const half = countedOtherwise(104, { segments: two, source: 'audio', bar1: 0 }, 0.5);
    if ('cant' in half) throw new Error('refused');
    expect(tempoLines(half.time.segments)).toMatchObject([{ bpm: half.bpm }]);
    expect(countedOtherwise(half.bpm, half.time, 2)).toMatchObject({ bpm: 104, time: { segments: two } });
  });
  it('a tempo that holds and would go past 20 or 400: nothing changes, and it says which', () => {
    const slow = at([120, 30_000], [36, 20_000], [120, 60_000]);
    expect(countedOtherwise(120, { segments: slow, source: 'audio', bar1: 0 }, 0.5)).toEqual({ cant: { at: 30_000, bpm: 36 } });
    // The song's last one, to its end.
    expect(countedOtherwise(120, { segments: slow.slice(0, 2), source: 'audio', bar1: 0 }, 0.5)).toEqual({ cant: { at: 30_000, bpm: 36 } });
    // It may be many short ones.
    const slows = at([120, 30_000], ...[39, 37, 35, 33, 31, 29].map((b): [number, number] => [b, 1_800]), [120, 60_000]);
    expect(countedOtherwise(120, { segments: slows, source: 'audio', bar1: 0 }, 0.5)).toEqual({ cant: { at: 30_000, bpm: 39 } });
    const fast = at([110, 30_000], [210, 20_000]);
    expect(countedOtherwise(110, { segments: fast, source: 'audio', bar1: 0 }, 2)).toEqual({ cant: { at: 30_000, bpm: 210 } });
  });
  it('after either, they say the same tempo, or nothing changed', () => {
    let n = 7;
    const any = (a: number, b: number) => a + ((n = (n * 48271) % 2147483647) / 2147483647) * (b - a);
    const pick = <X,>(xs: X[]) => xs[Math.floor(any(0, xs.length))];
    let changed = 0;
    for (let i = 0; i < 20_000; i++) {
      const main = any(40, 240);
      const other = () => pick([() => any(20, 40), () => any(40, 240), () => any(200, 400), () => main * any(0.9, 1.1)])();
      const map = at(...Array.from({ length: 1 + Math.floor(any(0, 6)) }, (): [number, number] => [pick([main, other()]), pick([any(200, 4_000), any(4_000, 8_000), any(8_000, 90_000)])]));
      const bar1 = pick([null, 0, any(0, 20_000)]);
      const bpm = Math.round(tempoLines(map, bar1 ?? 0)[0].bpm + pick([0, 0, 1, -2]));
      const by = pick([0.5, 2]);
      if (bpm * by < 40 || bpm * by > 240) continue;
      const time = { segments: map, source: 'audio' as const, bar1 };
      const got = countedOtherwise(bpm, time, by);
      const say = JSON.stringify({ bpm, by, time, got });
      if ('cant' in got) {
        expect(map, say).toContainEqual(got.cant);
        continue;
      }
      changed++;
      const its = got.time.segments;
      expect(sameBpm(got.bpm, tempoLines(its, bar1 ?? 0)[0].bpm), say).toBe(true);
      expect(its.every((s, k) => s.bpm >= 20 && s.bpm <= 400 && (!k || s.at > its[k - 1].at)), say).toBe(true);
      // At the end of it all, on the same beat.
      const from = bar1 ?? 0;
      const last = map[map.length - 1].at;
      const beats = Math.ceil((map.reduce((sum, s, k) => sum + (s.bpm * Math.max(0, (map[k + 1]?.at ?? last) - Math.max(s.at, from))) / 60_000, 0) + 60) * by);
      // (A stop right before its last line may take a while of that line to make up for.)
      if (from < last && its[its.length - 1].at <= last) expect(Math.abs(msForBeats(its, from, beats) - msForBeats(map, from, beats / by)), say).toBeLessThan(25);
    }
    expect(changed).toBeGreaterThan(8_000);
  });
});

describe('whose recording it is', () => {
  const draft = draftOf(song());
  it('belongs to the file in front, stored or just picked', () => {
    expect(clockOn({ ...draft, clock: clock() })).toBeTruthy();
    const f = picked();
    const other: SongDraft = { ...draft, clock: clock(), audio: { ref: OLD, file: f, link: '' } };
    expect(clockOn(other)).toBeNull();
    expect(changedFields(song(), other)).toEqual(['audio']);
    const on = frontFile(other)!;
    expect(on.source).toBe(f);
    const mine = { ...other, clock: clock({ on: on.id }) };
    expect(clockOn(mine)).toBeTruthy();
    // Uploaded: it follows the file.
    expect(timesWithFiles(mine, { ...mine, audio: { ref: NEW, file: null, link: '' } }).clock?.on).toBe(NEW);
  });
  it('a picked file can’t be kept on the device, nor what was set on it', () => {
    const f = picked();
    const d: SongDraft = { ...draft, audio: { ref: null, file: f, link: '' } };
    expect(keptEditOf(song(), { ...d, clock: clock({ on: frontFile(d)!.id }) }).draft.clock).toBeNull();
    expect(keptEditOf(song(), { ...draft, clock: clock() }).draft.clock).toBeTruthy();
  });
  it('a bandmate saves something else meanwhile: mine stays', () => {
    const mine = { ...draft, clock: clock() };
    expect(mergeWithTheirs(song(), mine, song({ key: 'G' })).draft.clock).toBe(mine.clock);
  });
});

describe('saved with the song', () => {
  it('BPM, tempo and bar 1 in one update', async () => {
    await saveSongDraft(song(), { ...draftOf(song()), bpm: '117', clock: clock() });
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0]).toMatchObject({ bpm: 117, first_downbeat_ms: 2_040, tempo_map: { v: 1, audio: audioKey(OLD), segments: [{ at: 0, bpm: 117.4 }] } });
    expect(timeOf(db.row, OLD)).toMatchObject({ bar1: 2_040, segments: [{ at: 0, bpm: 117.4 }] });
  });

  it('a phone on 1.1.0 reads it: a whole BPM, and a map of its own file', async () => {
    await saveSongDraft(song(), { ...draftOf(song()), bpm: '117', clock: clock() });
    expect(Number.isInteger(db.row.bpm)).toBe(true);
    expect(tempoMapFor(db.row.tempo_map, OLD)?.segments).toHaveLength(1);
  });

  it('a new file with its own tempo: written with it', async () => {
    db.row = { ...song({ audio_url: null }) } as unknown as Row;
    const base = song({ audio_url: null });
    await saveSongDraft(base, { ...draftOf(base), audio: { ref: NEW, file: null, link: '' }, clock: clock({ on: NEW }) });
    expect(db.updates).toHaveLength(1);
    expect(tempoMapFor(db.row.tempo_map, NEW)).toBeTruthy();
  });

  it('a file replaced by another: its tempo goes after it, once the new file is there', async () => {
    db.row = { ...song({ first_downbeat_ms: 900, tempo_map: { v: 1, audio: audioKey(OLD), source: 'click', segments: [{ at: 0, bpm: 99 }] } }) } as unknown as Row;
    const base = song({ first_downbeat_ms: 900 });
    await saveSongDraft(base, { ...draftOf(base), audio: { ref: NEW, file: null, link: '' }, clock: clock({ on: NEW, was: timeKey(db.row) }) });
    expect(db.updates).toHaveLength(2);
    expect(db.updates[0]).not.toHaveProperty('first_downbeat_ms');
    expect(timeOf(db.row, NEW)).toMatchObject({ bar1: 2_040, segments: [{ at: 0, bpm: 117.4 }] });
  });

  it('someone set it meanwhile: asked, never written over', async () => {
    db.row = { ...db.row, first_downbeat_ms: 777, tempo_map: { v: 1, audio: audioKey(OLD), source: 'click', segments: [{ at: 0, bpm: 118 }] } };
    const first = await saveSongDraft(song(), { ...draftOf(song()), clock: clock() });
    expect(db.updates).toHaveLength(0);
    expect(first.conflict?.conflicts).toMatchObject([{ field: 'clock', theirs: null }]);
    // Mine, chosen: it goes over theirs.
    await saveSongDraft(first.conflict!.theirs, first.conflict!.draft);
    expect(db.row.first_downbeat_ms).toBe(2_040);
  });

  it('sent twice: mine already there is not a conflict', async () => {
    const d = { ...draftOf(song()), clock: clock() };
    await saveSongDraft(song(), d);
    const res = await saveSongDraft({ ...song(), updated_at: db.row.updated_at as string }, d);
    expect(res.conflict).toBeUndefined();
  });
});

describe('the lyrics timing with it', () => {
  const row = { bpm: 120, time_signature: '4/4', audio_url: OLD, first_downbeat_ms: 0, tempo_map: null as unknown };
  const at = (t: { at: number[] }, r: typeof row, i: number) => msOfTicks(t.at[i], { bpm: r.bpm, meter: meterOf('4/4'), firstDownbeatMs: r.first_downbeat_ms, tempo: tempoMapFor(r.tempo_map, OLD) });

  it('lines tapped along the recording stay at their moment when bar 1, its tempo or ÷2 change', () => {
    for (const next of [
      { ...row, first_downbeat_ms: 2_000 },
      { ...row, bpm: 60 },
      { ...row, bpm: 117, first_downbeat_ms: 1_000, tempo_map: { v: 1, audio: audioKey(OLD), source: 'audio', segments: [{ at: 0, bpm: 117.4 }] } },
    ]) {
      const t = tapsPlacedAgain(taps(), row, next)!;
      expect(at(t, next, 1)).toBeCloseTo(8_000, -1);
    }
  });

  it('the band plays it faster: the lines keep their beats', () => expect(tapsPlacedAgain(taps(), row, { ...row, bpm: 126 })).toBeNull());
  it('bars per line are the band’s bars: never moved', () => expect(tapsPlacedAgain(taps({ mode: 'bars' }), row, { ...row, first_downbeat_ms: 2_000 })).toBeNull());
  it('another recording: never moved without a word', () => expect(tapsPlacedAgain(taps(), row, { ...row, audio_url: NEW, first_downbeat_ms: 2_000 })).toBeNull());

  it('bar 1 saved in the editor moves them in the same update', async () => {
    db.row = { ...db.row, line_timing: taps() };
    await saveSongDraft(song(), { ...draftOf(song()), clock: clock({ segments: [], bar1: 2_000 }) });
    expect((db.row.line_timing as { at: number[] }).at).toEqual([-4, 12]);
  });

  it('the recording replaced: the lines stay, and are known to be the old one’s', async () => {
    db.row = { ...db.row, line_timing: taps() };
    await saveSongDraft(song(), { ...draftOf(song()), audio: { ref: NEW, file: null, link: '' } });
    const kept = asLineTiming(db.row.line_timing);
    expect(kept?.at).toEqual([0, 16]);
    expect(tappedElsewhere(kept, audioKey(NEW))).toBe(true);
    expect(tappedElsewhere(kept, audioKey(OLD))).toBe(false);
  });
});

describe('lines and song parts, saved with the song too', () => {
  const t2 = { v: 1 as const, hash: lyricsHash(WORDS), at: [0, 8], mode: 'tap' as const };
  it('tapped here: written once, on their file, with a word changed in the same edit', async () => {
    const words = WORDS.replace('Half', 'All');
    await saveSongDraft(song(), { ...draftOf(song()), lyrics: words, lines: { on: OLD, lyrics: WORDS, timing: t2 }, parts: { on: OLD, order: [{ at: 0, label: 'Verse' }] } });
    expect(db.updates).toHaveLength(1);
    expect(db.row.line_timing).toMatchObject({ at: [0, 8], hash: lyricsHash(words), audio: audioKey(OLD) });
    expect(db.row.track_arrangement).toEqual({ v: 1, audio: audioKey(OLD), order: [{ at: 0, label: 'Verse' }] });
  });
  it('someone tapped them meanwhile: asked', async () => {
    db.row = { ...db.row, line_timing: taps() };
    const res = await saveSongDraft(song(), { ...draftOf(song()), lines: { on: OLD, lyrics: WORDS, timing: t2, was: 'null' } });
    expect(res.conflict?.conflicts.map((c) => c.field)).toEqual(['lines']);
  });
  it('taps on a file taken off are dropped, bars per line are not', () => {
    const d = { ...draftOf(song()), audio: { ref: NEW, file: null, link: '' } };
    expect(changedFields(song(), { ...d, lines: { on: OLD, lyrics: WORDS, timing: t2 } })).toEqual(['audio']);
    expect(changedFields(song(), { ...d, lines: { on: OLD, lyrics: WORDS, timing: { ...t2, mode: 'bars', bars: [2, 2] } } })).toEqual(['audio', 'lines']);
  });
});

it('lines tapped here, then bar 1 moved in the same edit: their moments stay', async () => {
  const time = { segments: [], source: 'tap' as const, bar1: 0 };
  const d = { ...draftOf(song()), bpm: '120', clock: { ...time, on: OLD } } as SongDraft;
  const counted = countedWith(d, null);
  const lines = { on: OLD, lyrics: WORDS, timing: { v: 1 as const, hash: lyricsHash(WORDS), at: [4, 12], mode: 'tap' as const }, counted };
  await saveSongDraft(song(), { ...d, lines, clock: { ...time, bar1: 1000, on: OLD } });
  expect(db.row.line_timing).toMatchObject({ at: [2, 10] });
});

describe('lines tapped on a stored recording with its own tempo and bar 1, through the editor’s Save', () => {
  /** As the editor sends it: its files uploaded, then saved (useSongEdit). */
  const send = (base: Song, d: SongDraft) => saveSongDraft(base, timesWithFiles(d, { ...d }));
  const map = (on: string) => ({ v: 1, audio: audioKey(on), source: 'click', segments: [{ at: 1_000, bpm: 120 }, { at: 17_000, bpm: 92 }] });
  const time = (on: string) => timeOf({ tempo_map: map(on), first_downbeat_ms: 1_000 }, on);
  const tapped = (at: number[]) => ({ v: 1 as const, hash: lyricsHash(WORDS), at, mode: 'tap' as const });

  it('only the lines were set: they are written as they were tapped, from its bar 1', async () => {
    db.row = { ...db.row, tempo_map: map(OLD), first_downbeat_ms: 1_000 };
    const d = draftOf(song());
    await send(song(), { ...d, lines: { on: OLD, lyrics: WORDS, timing: tapped([0, 40]), counted: countedWith(d, time(OLD)) } });
    expect(db.row.line_timing).toMatchObject({ at: [0, 40] });
  });

  it('bar 1 moved after: they stay at their moments', async () => {
    db.row = { ...db.row, tempo_map: map(OLD), first_downbeat_ms: 1_000 };
    const d = draftOf(song());
    await send(song(), { ...d, clock: { ...time(OLD), bar1: 2_000, on: OLD }, lines: { on: OLD, lyrics: WORDS, timing: tapped([4, 12]), counted: countedWith(d, time(OLD)) } });
    expect(db.row.line_timing).toMatchObject({ at: [2, 10] });
  });

  it('the other of its two files put in front, and tapped: counted with its own', async () => {
    const two = { audio_url: OLD, other_audio_url: 'sb://song-files/b1/track/ferry.mp3', backing_track: false };
    db.row = { ...db.row, ...two, tempo_map: null, first_downbeat_ms: null, other_audio_timing: { tempo_map: map(two.other_audio_url), first_downbeat_ms: 1_000 } };
    const d = { ...draftOf(song(two)), backingTrack: true };
    expect(frontFile(d)?.id).toBe(two.other_audio_url);
    await send(song(two), { ...d, lines: { on: two.other_audio_url, lyrics: WORDS, timing: tapped([0, 40]), counted: countedWith(d, time(two.other_audio_url)) } });
    expect(db.row.line_timing).toMatchObject({ at: [0, 40] });
  });

  it('a file just picked: nothing is stored for it, what was set here counts', () => {
    const f = picked();
    const d: SongDraft = { ...draftOf(song()), audio: { ref: null, file: f, link: '' } };
    const on = frontFile(d)!.id;
    const mine: SongDraft = { ...d, clock: { segments: [], source: 'tap', bar1: 1_000, on }, lines: { on, lyrics: WORDS, timing: tapped([4, 12]), counted: countedWith(d, { segments: [], source: 'tap', bar1: 0 }) } };
    expect(timesWithFiles(mine, { ...mine, audio: { ref: NEW, file: null, link: '' } }).lines).toMatchObject({ on: NEW, timing: { at: [2, 10] } });
  });
});
