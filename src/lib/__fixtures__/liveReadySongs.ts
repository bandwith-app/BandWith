/**
 * Invented songs for "Live-ready songs" (docs/plans/live-ready-songs.md §8):
 * one per way bands write chords, by an invented New York-area band
 * (The Hudson Line). Words are made up. Used by playhead.test.ts,
 * chordSync.test.ts, liveReadiness.test.ts and the lit-chord guard.
 */
import type { SongChart } from '../ireal';

export interface FixtureSong {
  title: string;
  lyrics: string;
  bpm: number;
  timeSignature?: string;
  durationSeconds?: number | null;
  chart?: SongChart | null;
  /** songs.line_timing (Sync lines, part 3). */
  lineTiming?: unknown;
}

/** A chord row at the top of the section (the editor's own format), then four sung lines. */
export const rowThenLines: FixtureSong = {
  title: 'Ferry Lights',
  bpm: 120,
  lyrics: [
    '# Verse',
    '♪ [Am] [F] [C] [G]',
    'Ferry lights across the water',
    'Staten Island fading slow',
    'Every horn a little louder',
    'Calling everyone I know',
    '',
    '# Chorus',
    '♪ [F] [G] [Am] [Am]',
    'Hold the rail and sing it',
    'Hold the rail and sing it home',
  ].join('\n'),
};

/** Classic chords over words: a row above each sung line. */
export const rowAboveEachLine: FixtureSong = {
  title: 'Route 9 Diner',
  bpm: 100,
  lyrics: [
    '# Verse',
    '♪ [C]  [G]',
    'Coffee at the Route 9 diner',
    '♪ [Am]  [F]',
    'Pancakes stacked up to the sky',
    '♪ [C]  [G]',
    'Waitress knows our band by name',
    '♪ [F]  [C]',
    'Never tells us why',
  ].join('\n'),
};

/** An instrumental intro row with "x2", then a verse with its row. */
export const introRowTwice: FixtureSong = {
  title: 'Montauk Highway',
  bpm: 110,
  lyrics: [
    '# Intro',
    '♪ [D] [A] [Bm] [G]  x2',
    '',
    '# Verse',
    '♪ [D] [A] [Bm] [G]',
    'Montauk highway after midnight',
    'Windows down and radio on',
    '',
    '# Outro',
    '♪ [G] | [D]  (x3)',
  ].join('\n'),
};

/** Rows with bar lines ("|") and with the wide gap between bars. */
export const barsAndGaps: FixtureSong = {
  title: 'Hoboken Rain',
  bpm: 96,
  lyrics: [
    '# Verse',
    '♪ [E] [A] | [B] | [E]',
    'Rain on the Hoboken pier',
    'Umbrellas out on Washington',
    'Nobody leaving here',
    '',
    '# Chorus',
    '♪ [A]  [E]  [B]  [B7]',
    'Wait it out wait it out',
    'Under the awning till the sun',
  ].join('\n'),
};

/** Chords over words, written inline: no rows. */
export const chordsOverWords: FixtureSong = {
  title: 'Jersey Turnpike',
  bpm: 120,
  lyrics: [
    '# Verse',
    '[G]Exit thirteen and the [C]tolls are high',
    '[G]Sodium lights in a [D]purple sky',
    '# Chorus',
    '[C]Turnpike [G]turnpike',
    '[D]Take me [G]home',
  ].join('\n'),
};

/** A song with a chord chart: unchanged by the chord-row rule. */
export const chartSong: FixtureSong = {
  title: 'Queens Boulevard',
  bpm: 120,
  lyrics: '# Verse\nQueens Boulevard at seven\nEverybody on the train\n# Chorus\nRide on ride on',
  chart: {
    v: 1,
    source: 'ireal',
    title: 'Queens Boulevard',
    time: '4/4',
    sections: [
      { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['Am'] }, { chords: ['F'] }, { chords: ['G'] }] },
      { label: 'Chorus', bars: [{ chords: ['F'] }, { chords: ['G'] }] },
    ],
  },
};

/** Road-map words on a row: "repeat" plays it twice, "to top" is shown, not played (D2). */
export const roadMapWords: FixtureSong = {
  title: 'Coney Island Lights',
  bpm: 120,
  lyrics: [
    '# Intro',
    '♪ [C] [F] repeat',
    '',
    '# Verse',
    '♪ [C] [F]',
    'Wonder Wheel is turning',
    'Cyclone rattling by',
    '',
    '# Outro',
    '♪ [C] [G] to top',
  ].join('\n'),
};

/** The row written once: Verse 2 plays Verse 1's progression; a row with a note after it ("to chorus"). */
export const rowWrittenOnce: FixtureSong = {
  title: 'Bleecker Street',
  bpm: 120,
  lyrics: [
    '# Verse 1',
    '♪ [G] [Em] [C] [D]',
    'Bleecker Street on a Sunday',
    'Records stacked up to the door',
    '',
    '# Chorus',
    '♪ [C] [D] [G] [G]  to chorus',
    'Play it one more time',
    'Play it one more time',
    '',
    '# Verse 2',
    'Washington Square at sundown',
    'Someone singing out of tune',
  ].join('\n'),
};

/** Every lyrics-only fixture (the lit-chord guard runs on these). */
export const LYRIC_FIXTURES: FixtureSong[] = [rowThenLines, rowAboveEachLine, introRowTwice, barsAndGaps, chordsOverWords, roadMapWords, rowWrittenOnce];
