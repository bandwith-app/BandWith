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
import { scaledTime, tempoLines, timeKey, timeOf, withChange, withLine, withoutLine, type DraftClock } from '@/lib/songClock';
import { audioKey, msForBeats, tempoMapFor } from '@/lib/tempoMap';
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
    const [, line] = tempoLines(map);
    expect(withLine(map, line, { bpm: 130 })).toEqual([map[0], map[1], { at: 92_000, bpm: 130 }]);
    expect(withLine(map, line, { at: 94_000 })).toEqual([map[0], map[1], { at: 94_000, bpm: 128 }]);
    expect(withoutLine(map, line)).toEqual([map[0], map[1]]);
  });
  it('the first change on a song with one BPM keeps it until there', () => {
    expect(withChange([], 118, 92_000, 128)).toEqual([{ at: 0, bpm: 118 }, { at: 92_000, bpm: 128 }]);
  });
  it('÷2 and ×2 count the same beats: the click stays on them', () => {
    const half = scaledTime({ segments: map, source: 'click', bar1: 500 }, 0.5)!;
    expect(msForBeats(half.segments, 500, 100)).toBeCloseTo(msForBeats(map, 500, 200), 3);
    expect(half.bar1).toBe(500);
    expect(scaledTime({ segments: [{ at: 0, bpm: 30 }], source: 'tap', bar1: null }, 0.5)).toBeNull();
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
