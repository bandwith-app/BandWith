import { describe, expect, it } from 'vitest';
import { decodeText, looksLikeLrc, lrcPlacedAgain, otherLength, parseLrc, timesFitWords, timingFromLineTimes } from '../lrc';
import { validLineTiming } from '../lineTiming';
import { carryLineTiming } from '../lineTimingCarry';
import { meterOf } from '../meter';

// Made-up words only: no real song.
const clock = (over = {}) => ({ bpm: 120, meter: meterOf('4/4'), firstDownbeatMs: null, tempo: null, ...over });

describe('.lrc: words and times', () => {
  it('title, artist, length, words in stanzas with names, a time per line', () => {
    const r = parseLrc(
      ['[ti:Paper Boats]', '[ar:The Test Band]', '[al:Made up]', '[length: 3:05]', '[00:12.40]Lanterns on the water', '[00:16.40]Counting every train', '[00:20.00]', '[00:22.00]Hold the light', '[00:26]Till the morning', '[00:30.00]', '[00:32.5]Silver ferries sleeping', '[00:36.500]Letters in the rain', '[00:40.00]', '[00:42.00]Hold the light', '[00:46.00]Till the morning'].join('\r\n'),
    )!;
    expect(r).toMatchObject({ title: 'Paper Boats', artist: 'The Test Band', times: { lengthMs: 185000 } });
    expect(r.lyrics).toBe('# Verse 1\nLanterns on the water\nCounting every train\n\n# Chorus\nHold the light\nTill the morning\n\n# Verse 2\nSilver ferries sleeping\nLetters in the rain\n\n# Chorus\nHold the light\nTill the morning');
    expect(r.times!.ms).toEqual([12400, 16400, 22000, 26000, 32500, 36500, 42000, 46000]);
  });

  it('a line with several times is sung again there; times out of order are put in order', () => {
    const r = parseLrc('[00:30.00][00:10.00]Hold the light\n[00:20.00]One verse\n[00:40.00]Two verse')!;
    expect(r.times!.lyrics.split('\n').filter((l) => l && !l.startsWith('#'))).toEqual(['Hold the light', 'One verse', 'Hold the light', 'Two verse']);
    expect(r.times!.ms).toEqual([10000, 20000, 30000, 40000]);
  });

  it('offset: plus brings the words sooner, never before the start', () => {
    expect(parseLrc('[offset:+500]\n[00:00.20]one a\n[00:10.00]two b')!.times!.ms).toEqual([0, 9500]);
    expect(parseLrc('[offset: -500]\n[00:01.00]one a\n[00:10.00]two b')!.times!.ms).toEqual([1500, 10500]);
  });

  it('a time per word: the line’s is enough', () => {
    const r = parseLrc('[00:10.00] <00:10.00> Hold <00:10.50> the <00:11.00> light\n[00:14.00]<00:14.00>Till <00:14.60>morning')!;
    expect(r.lyrics).toBe('Hold the light\nTill morning');
    expect(r.times!.ms).toEqual([10000, 14000]);
  });

  it('every way of writing a time', () => {
    const r = parseLrc('[0:05]a one\n[00:06.1]b two\n[00:07:50]c three\n[00:08,250]d four\n[01:00:00.00]e five')!;
    expect(r.times!.ms).toEqual([5000, 6100, 7500, 8250, 3600000]);
  });

  it('a line with no time goes between its neighbours and is named to tap again', () => {
    const r = parseLrc('[00:10.00]one a\nno time here\n[00:20.00]three c\nthe end')!;
    expect(r.times).toMatchObject({ ms: [10000, 15000, 20000, 22000], guessed: [1, 3] });
    expect(timingFromLineTimes(r.times!, r.lyrics, clock())!.retap).toEqual([1, 3]);
  });

  it('section names in the file are sections, not lines', () => {
    const r = parseLrc('[00:05.00][Verse 1]\n[00:05.00]one a\n[00:09.00]two b\n[00:14.00]Chorus:\n[00:14.00]three c')!;
    expect(r.lyrics).toBe('# Verse 1\none a\ntwo b\n\n# Chorus\nthree c');
    expect(r.times!.ms).toEqual([5000, 9000, 14000]);
  });

  it('credits and notes for a pause are not words', () => {
    const r = parseLrc('[00:00.00]Writer(s): Ana Test\n[00:05.00]one a\n[00:09.00]♪\n[00:20.00]two b')!;
    expect(r.lyrics).toBe('# Verse 1\none a\n\n# Verse 2\ntwo b');
    expect(r.leftOut).toEqual(['Writer(s): Ana Test']);
    expect(r.times!.ms).toEqual([5000, 20000]);
  });

  it('no empty lines in the file: its long silences split the stanzas', () => {
    const r = parseLrc('[00:10]one a\n[00:13]two b\n[00:16]three c\n[00:30]four d\n[00:33]five e')!;
    expect(r.lyrics).toBe('# Verse 1\none a\ntwo b\nthree c\n\n# Verse 2\nfour d\nfive e');
  });

  it('plain words, chords in brackets and ChordPro are not .lrc', () => {
    for (const s of ['one a\ntwo b', '[Am]one [G]two', '{title: x}\n[Am]one', '[Verse 1]\none', '[00:10]only one']) expect(looksLikeLrc(s)).toBe(false);
  });

  it('old encodings keep their accents', () => {
    expect(decodeText(new Uint8Array([0x70, 0x65, 0x72, 0x63, 0x68, 0xe9]))).toBe('perché');
    expect(decodeText(new TextEncoder().encode('perché'))).toBe('perché');
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0xe9, 0x00, 0x61, 0x00])).replace('\ufeff', '')).toBe('éa');
  });
});

describe('the times in the song', () => {
  const lrc = parseLrc('[00:10.00]Lanterns on the water\n[00:12.00]Counting every train\n[00:14.00]Hold the light')!;

  it('are the ones Live follows: beats from bar 1, with the BPM and bar 1 of the song', () => {
    const { timing, retap } = timingFromLineTimes(lrc.times!, lrc.lyrics, clock({ firstDownbeatMs: 2000 }))!;
    expect(timing.at).toEqual([16, 20, 24]);
    expect(retap).toEqual([]);
    expect(validLineTiming(timing, lrc.lyrics)).not.toBeNull();
    expect(timingFromLineTimes(lrc.times!, lrc.lyrics, clock({ bpm: null }))).toBeNull();
  });

  it('fit words the song already has, with its chords and sections', () => {
    const mine = '# Verse\n[Am]Lanterns on the [G]water\nCounting every train\n\n# Chorus\nHold the light';
    expect(timesFitWords(lrc.times!, mine)).toBe(true);
    expect(validLineTiming(timingFromLineTimes(lrc.times!, mine, clock())!.timing, mine)!.at).toEqual([20, 24, 28]);
    expect(timesFitWords(lrc.times!, 'Another song\nwith other words')).toBe(false);
    expect(timesFitWords(lrc.times!, '')).toBe(false);
  });

  it('say when the band’s recording has another length', () => {
    expect(otherLength({ ...lrc.times!, lengthMs: 185000 }, 212)).toEqual({ file: 185, song: 212 });
    expect(otherLength({ ...lrc.times!, lengthMs: 185000 }, 186)).toBeNull();
    expect(otherLength(lrc.times!, 212)).toBeNull();
    expect(otherLength(lrc.times!, 11)).toEqual({ file: 14, song: 11 });
    expect(otherLength({ ...lrc.times!, lengthMs: 185000 }, null)).toBeNull();
  });
});

// Second review, 12-22: what real files hold besides words with one time each.
describe('files as they are found', () => {
  const words = (r: { lyrics: string }) => r.lyrics.split('\n').filter((l) => l && !l.startsWith('#'));

  it('M1: a sound in brackets is a pause, an unknown name a section: the times stay', () => {
    const r = parseLrc('[00:00.00][Music]\n[00:05.00]one a\n[00:09.00]two b\n[00:14.00][Hook]\n[00:14.00]three c\n[00:20.00][Applause]')!;
    expect(r.times!.ms).toEqual([5000, 9000, 14000]);
    expect(r.lyrics).toBe('one a\ntwo b\n\n# Hook\nthree c');
  });

  it('M2: an empty line after every line is the file’s way of writing, not a verse each', () => {
    const r = parseLrc(['one a', 'two b', 'three c', 'four d', 'five e'].map((w, i) => `[00:${10 + i * 4}.00]${w}\n[00:${13 + i * 4}.00]`).join('\n'))!;
    expect(r.lyrics).toBe('one a\ntwo b\nthree c\nfour d\nfive e');
    // Two empty lines are a stanza there.
    const wide = parseLrc('[00:10]one a\n\n[00:14]two b\n\n\n[00:18]three c\n\n[00:22]four d')!;
    expect(wide.lyrics).toBe('# Verse 1\none a\ntwo b\n\n# Verse 2\nthree c\nfour d');
  });

  it('M3: a time per word in square brackets too', () => {
    const r = parseLrc('[00:10.00]paper [00:10.50]boats\n[00:14.00]on [00:14.60]the water')!;
    expect(words(r)).toEqual(['paper boats', 'on the water']);
    expect(r.times!.ms).toEqual([10000, 14000]);
  });

  it('M6: each line with its translation: the words sung stay, the translation is left out', () => {
    const r = parseLrc('[00:10]Lanterns shine\n[00:10]Brillano lanterne\n[00:14]Trains go by\n[00:14]Passano treni\n[00:18]Morning comes\n[00:18]Viene il mattino')!;
    expect(words(r)).toEqual(['Lanterns shine', 'Trains go by', 'Morning comes']);
    expect(r.times!.ms).toEqual([10000, 14000, 18000]);
    expect(r.leftOut).toEqual(['Brillano lanterne', 'Passano treni', 'Viene il mattino']);
    // Two voices at the same moment now and then: both are sung.
    expect(words(parseLrc('[00:10]one a\n[00:14]two b\n[00:14]three c\n[00:18]four d\n[00:22]five e')!)).toHaveLength(5);
  });

  it('every line at the same moment: words with no times, and it says so', () => {
    const r = parseLrc('[00:00.00]one a\n[00:00.00]two b\n[00:00.00]three c')!;
    expect(r.times).toBeUndefined();
    expect(r.timesLost).toBe(true);
    expect(words(r)).toHaveLength(3);
  });

  it('a section with several times is there each time', () => {
    const r = parseLrc('[00:10][00:30]Chorus:\n[00:10][00:30]Hold the light\n[00:20][Verse]\n[00:20]one a')!;
    expect(r.lyrics).toBe('# Chorus\nHold the light\n\n# Verse\none a\n\n# Chorus\nHold the light');
  });

  it('a timed line that is only "Solo" or "Final" is sung; a backing line in brackets is told', () => {
    expect(words(parseLrc('[00:10]Solo\n[00:14]per te')!)).toEqual(['Solo', 'per te']);
    expect(parseLrc('[00:10]one a\n[bg: ooh far away]\n[00:14]two b')!.leftOut).toEqual(['ooh far away']);
  });

  it('one broken byte doesn’t spoil every accent', () => {
    const good = new TextEncoder().encode('perché però così già più');
    expect(decodeText(new Uint8Array([...good, 0x20, 0xff]))).toContain('perché però così già più');
  });
});


describe('the second review (12-22)', () => {
  const words = '# Verse\none a\ntwo b\nthree c';
  const times = { lyrics: words, ms: [2000, 6000, 10000] };
  const row = { bpm: 100, time_signature: '4/4', chord_chart: null, audio_url: null, tempo_map: null, first_downbeat_ms: null };
  const at = (t: { at: number[] } | null, bpm: number) => t!.at.map((x) => Math.round((x * 60000) / bpm));

  it('N1: the BPM corrected before the recording is added: the lines go to the file’s moments', () => {
    const t = timingFromLineTimes(times, words, clock({ bpm: 100 }))!.timing;
    expect(t.ms).toEqual([2000, 6000, 10000]);
    // No recording: the band's own tempo leads, nothing moves.
    expect(lrcPlacedAgain(t, row, { ...row, bpm: 120 })).toBeNull();
    const placed = lrcPlacedAgain(t, { ...row, bpm: 120 }, { ...row, bpm: 120, audio_url: 'song-files/b/a.mp3' });
    expect(at(placed, 120)).toEqual([2000, 6000, 10000]);
    expect(placed!.ms).toEqual(t.ms);
  });

  it('L1: bar 1 set far too late, then right: no line stays squashed at the start', () => {
    const audio = { ...row, bpm: 120, audio_url: 'song-files/b/a.mp3' };
    const t = timingFromLineTimes(times, words, clock())!.timing;
    const late = lrcPlacedAgain(t, audio, { ...audio, first_downbeat_ms: 60000 })!;
    const right = lrcPlacedAgain(late, { ...audio, first_downbeat_ms: 60000 }, audio)!;
    expect(right.at).toEqual(t.at);
  });

  it('words edited: the moments follow their lines, a new line between two gets one in between', () => {
    const t = timingFromLineTimes(times, words, clock())!.timing;
    const next = '# Verse\none a\ntwo b\nbrand new words\nthree c';
    const c = carryLineTiming(words, next, t)!.timing;
    expect(c.ms).toEqual([2000, 6000, 8000, 10000]);
    expect(validLineTiming(JSON.parse(JSON.stringify(c)), next)).toMatchObject({ from: 'lrc', ms: c.ms });
  });

  it('L2: a line that is the same in both languages, and translations a few hundredths later', () => {
    const r = parseLrc('[00:10.00]one a\n[00:10.02]uno a\n[00:14.00]Oh la la\n[00:14.00]Oh la la\n[00:18.00]three c\n[00:18.01]tre c\n[00:22.00]four d\n[00:22.00]quattro d')!;
    expect(r.lyrics.split('\n').filter((l) => l && !l.startsWith('#'))).toEqual(['one a', 'Oh la la', 'three c', 'four d']);
    expect(r.leftOut).toEqual(['uno a', 'tre c', 'quattro d']);
  });

  it('L3: "[Hook: Ana]" names a part and who sings it; "[bg: far away]" is sung', () => {
    const r = parseLrc('[00:10]one a\n[Hook: Ana]\n[00:14]two b\n[00:18][bg: far away]\n[00:22][Skit: door closes]\n[00:26]three c')!;
    expect(r.lyrics).toBe('one a\n\n# Hook: Ana\ntwo b\nfar away\n\n# Skit: door closes\nthree c');
    expect(r.leftOut).toBeUndefined();
  });

  it('L6: what the file says about itself is not shown as words left out', () => {
    expect(parseLrc('[total: 03:05]\n[hash: 9f2a]\n[sign: x1]\n[00:10]one a\n[00:14]two b')!.leftOut).toBeUndefined();
  });
});

describe('the third review (12-22)', () => {
  it('a heading with no time goes with the line under it, also when lines come back later', () => {
    const got = parseLrc('[Chorus]\n[00:40.00][01:20.00]Hold the light\n[Verse]\n[00:10.00]Lanterns on the water\n[00:14.00]Counting every train')!;
    expect(got.lyrics).toBe('# Verse\nLanterns on the water\nCounting every train\n\n# Chorus\nHold the light\nHold the light');
  });

  it('a time per word in square brackets, the first one twice: the line is there once', () => {
    const got = parseLrc('[00:10.00][00:10.00]Hold [00:10.50]the [00:11.00]light\n[00:14.00][00:14.02]Counting [00:14.50]trains')!;
    expect(got.lyrics).toBe('Hold the light\nCounting trains');
    expect(got.times!.ms).toEqual([10000, 14000]);
  });

  it('who wrote it, with a time: left out and said, not sung', () => {
    const got = parseLrc('[00:00.00]Written by: Test Writer\n[00:01.00]Music: Test Band\n[00:10.00]Written by the river\n[00:14.00]Music: the only thing I need\n[00:18.00]Music all night\n[03:00.00]Produced by: Test Maker')!;
    expect(got.lyrics).toBe('Written by the river\nMusic: the only thing I need\nMusic all night');
    expect(got.leftOut).toEqual(['Written by: Test Writer', 'Music: Test Band', 'Produced by: Test Maker']);
  });
});
