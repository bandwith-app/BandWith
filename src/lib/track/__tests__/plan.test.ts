import { describe, expect, it } from 'vitest';
import type { Song } from '@/lib/services/songs';
import { liveLines, timingFromBars } from '@/lib/lineTiming';
import { songMeter } from '@/lib/meter';
import { buildTimeline } from '@/lib/playhead';
import { playsInLive } from '../live';
import { asPlan, barsIn, barsOf, dbOf, DB_MIN, levelOf, placeText, planColumns, planWithBpm, shiftFor, tempoLabel, timingOf, type TrackPlan } from '../plan';
import { inPhrases, sectionsCut, sectionsFrom, sectionsWithTimes } from '../sections';
import { planPlayed, planTimeline } from '../timeline';

const M = songMeter({ timeSignature: '4/4', chart: null });
const WORDS = '# Verse\nHarbor lights are low tonight\nNobody at the pier\n\n# Chorus\nRow me home\nRow me slow';
const t = (k: string, v?: Record<string, unknown>) => k.replace(/\{(\w+)\}/g, (_, x) => String(v?.[x]));
const plan = (p: Partial<TrackPlan> = {}): TrackPlan => ({
  v: 1,
  file: 'sb://song-files/a.mp3',
  bpm: 120,
  segments: [{ at: 1000, bpm: 120 }],
  bar1: 1000,
  from: 'audio',
  ok: { grid: true, sections: true, lyrics: true },
  sections: [
    { name: 'Intro', bars: 4, lines: [] },
    { name: 'Verse', bars: 8, lines: [{ i: 0, t: 0 }, { i: 1, t: 15 }] },
    { name: 'Chorus', bars: 4, lines: [{ i: 2, t: -1 }, { i: 3, t: 8 }] },
  ],
  key: 'D',
  track: 1,
  click: 0.8,
  ...p,
});

describe('a place, a tempo and a level, as a musician says them', () => {
  it('bar and beat, and the pickup before bar 1', () => {
    expect(placeText(0, M, t)).toBe('Bar 1');
    expect(placeText(4 * 11 + 2, M, t)).toBe('Bar 12, beat 3');
    expect(placeText(-1, M, t)).toBe('Before bar 1');
  });
  it('BPM; the note it counts in 6/8', () => {
    expect(tempoLabel(92, M)).toBe('92 BPM');
    expect(tempoLabel(60, songMeter({ timeSignature: '6/8', chart: null }))).toBe('♩. = 60');
  });
  it('dB, there and back; the bottom is off', () => {
    expect(dbOf(1)).toBe(0);
    expect(dbOf(levelOf(-6))).toBe(-6);
    expect(levelOf(DB_MIN)).toBe(0);
  });
  it('semitones to the song’s key, the short way', () => {
    expect(shiftFor('D', 'C')).toBe(-2);
    expect(shiftFor('', 'C')).toBe(0);
  });
});

describe('the song’s BPM, typed while it has a plan', () => {
  it('with no file the bars take it; on a file only half and double', () => {
    expect(planWithBpm(plan({ file: '', segments: [], bar1: 0 }), 96)?.bpm).toBe(96);
    expect(planWithBpm(plan(), 60)?.bpm).toBe(60);
    expect(planWithBpm(plan(), 97)).toBeNull();
  });
});

describe('sections from the words', () => {
  const d = { lyrics: WORDS, chart: null, timeSignature: '4/4', durationSeconds: 96 };
  it('every line has a place, in its own part', () => {
    const s = sectionsFrom(d as never, M, 120, 48);
    expect(s.flatMap((x) => x.lines.map((l) => l.i)).sort()).toEqual([0, 1, 2, 3]);
    expect(s.find((x) => x.name === 'Chorus')?.lines.map((l) => l.i)).toEqual([2, 3]);
  });
  it('times the song already had land on them, a pickup with the section it leads to', () => {
    const was = timingFromBars(WORDS, [7.75, 2.25, 2, 2], M.num);
    const s = plan().sections.map((x) => ({ ...x, lines: [] }));
    const got = sectionsWithTimes(s, was, WORDS, M);
    expect(got?.flatMap((x) => x.lines).length).toBe(4);
  });
});

describe('sections with no chart', () => {
  it('fill the file, not the length written on the song', () => {
    const d = { lyrics: '# Verse\nOne\nTwo\n# Chorus\nThree', chart: null, timeSignature: '4/4', durationSeconds: 214 };
    expect(barsOf(sectionsFrom(d as never, M, 120, 16))).toBe(16);
    // Two tempos: the bars the file has, not its minutes at the first one.
    expect(barsIn({ bpm: 120, bar1: 1000, segments: [{ at: 1000, bpm: 120 }, { at: 17000, bpm: 92 }] }, 37870, M)).toBe(16);
  });
  it('start on phrases of four bars', () => {
    expect(inPhrases([11, 5])).toEqual([12, 4]);
    expect(inPhrases([3, 9, 6])).toEqual([4, 8, 6]);
    expect(inPhrases([1, 1, 16])).toEqual([4, 4, 10]);
    expect(inPhrases([3, 3])).toEqual([3, 3]);
  });
});

describe('a cut version', () => {
  const cut = sectionsCut(plan().sections, { v: 1, order: [{ at: 2, label: 'Chorus' }, { at: 2, label: 'Chorus' }] });
  it('plays its own sections; the lines it leaves out are known', () => {
    expect(cut.sections.map((s) => [s.name, s.lines.length])).toEqual([['Chorus', 2], ['Chorus', 0]]);
    expect(cut.skip).toEqual([0, 1]);
  });
  it('lights only the lines it plays, and gives an older app no wrong times', () => {
    const p = plan(cut);
    const got = planTimeline(p, WORDS, liveLines(WORDS), [], [], M)!;
    expect(got.cues.map((c) => c.line)).toEqual([2, 3, 2, 3]);
    expect(timingOf(p, WORDS, M)).toBeNull();
  });
});

describe('two voices at once', () => {
  it('a line stays lit under the next one', () => {
    const lyrics = '# Verse\n{v2}Harbor lights are low{/v2}\nNobody at the pier\n{v2}Row me home{/v2}\nRow me slow';
    const p = plan({ sections: [{ name: 'Verse', bars: 8, lines: [0, 1, 2, 3].map((i) => ({ i, t: i * 8 })) }], over: [[0, 32]] });
    const tl = buildTimeline({ chart: null, lyrics, bpm: 120, timeSignature: '4/4', trackPlan: p });
    expect(tl?.overlaps).toEqual([{ line: 0, with: 1, at: 0, from: 2, until: 4 }]);
    expect(timingOf(p, lyrics, M)?.over).toEqual([[0, 32]]);
  });
});

describe('what the bars show while it plays', () => {
  const lines = liveLines(WORDS);
  it('each line on its beat, a pickup in the bar before', () => {
    const got = planTimeline(plan(), WORDS, lines, [], [], M)!;
    expect(got.sections.map((s) => [s.label, s.start, s.length])).toEqual([['Intro', 0, 4], ['Verse', 4, 8], ['Chorus', 12, 4]]);
    expect(got.cues.map((c) => c.at)).toEqual([4, 7.75, 11.75, 14]);
    expect(got.sections[0].lyric).toBeNull();
  });
  it('lines nobody confirmed don’t light: the section does', () => {
    const got = planTimeline(plan({ ok: { grid: true, sections: true, lyrics: false } }), WORDS, lines, [], [], M)!;
    expect(got.cues).toEqual([]);
    expect(got.sections[1].lyric).toBe(lines[0].section);
  });
  it('a chorus sung again lights the same lines', () => {
    const again = plan();
    const got = planTimeline({ ...again, sections: [...again.sections, { name: 'Chorus', bars: 4, lines: [] }] }, WORDS, lines, [], [], M)!;
    expect(got.cues.slice(-2)).toEqual([{ at: 15.75, line: 2 }, { at: 18, line: 3 }]);
  });
  it('drives nothing on another file, or before its sections are confirmed', () => {
    expect(planPlayed(plan(), 'sb://song-files/b.mp3')).toBeNull();
    expect(planPlayed(plan({ ok: { grid: true, sections: false, lyrics: false } }), 'sb://song-files/a.mp3')).toBeNull();
    expect(planPlayed(plan({ file: '' }), 'sb://song-files/b.mp3')).not.toBeNull();
    expect(planTimeline(plan(), `${WORDS}\nOne more line`, lines, [], [], M)).toBeNull();
  });
  it('the timeline Practice and Live build follows it', () => {
    const tl = buildTimeline({ chart: null, lyrics: WORDS, bpm: 120, timeSignature: '4/4', durationSeconds: 33, trackPlan: plan() });
    expect(tl?.sections.map((s) => s.label)).toEqual(['Intro', 'Verse', 'Chorus']);
  });
});

describe('what is saved', () => {
  const base = { id: 's', lyrics: WORDS, time_signature: '4/4', audio_url: 'sb://song-files/a.mp3', chord_chart: null } as unknown as Song;
  it('the plan, and the tempo, bar 1 and lines an older app follows', () => {
    const c = planColumns(base, {}, plan());
    expect(c).toMatchObject({ track_plan: { v: 1 }, first_downbeat_ms: 1000, tempo_map: { source: 'audio' } });
    expect((c.line_timing as { at: number[] }).at).toHaveLength(4);
  });
  it('made on another file: only the plan', () => {
    expect(Object.keys(planColumns({ ...base, audio_url: 'sb://song-files/b.mp3' } as Song, {}, plan()))).toEqual(['track_plan']);
  });
  it('anything that isn’t a plan is none', () => {
    for (const x of [null, [], 'x', {}, { v: 2 }, { ...plan(), sections: [] }]) expect(asPlan(x)).toBeNull();
    expect(asPlan(JSON.parse(JSON.stringify(plan())))).not.toBeNull();
  });
});

describe('how Live plays the file', () => {
  const song = { audio: 'sb://song-files/a.mp3', trackPlan: plan(), key: 'D', timeSignature: '4/4' };
  it('as it is with nothing to change', () => {
    expect(playsInLive(song, false)).toBeNull();
  });
  it('in the key of tonight, and with the click for who runs it', () => {
    expect(playsInLive({ ...song, key: 'C' }, false)).toMatchObject({ shift: -2, split: false });
    expect(playsInLive(song, true)).toMatchObject({ shift: 0, split: true });
  });
  it('a plan of another file changes nothing', () => {
    expect(playsInLive({ ...song, audio: 'sb://song-files/b.mp3', key: 'C' }, false)).toBeNull();
  });
});
