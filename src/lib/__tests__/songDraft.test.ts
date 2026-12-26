import { describe, expect, it } from 'vitest';
import type { Song } from '@/lib/services/songs';
import { draftChanges, draftOf, keepBothNotes, mergeWithTheirs, structureRows, type SongDraft } from '@/lib/songDraft';

/*
 * One editor, one draft (Dec 20 feedback, cases 35, 36, 41, 251): the song's
 * editable fields in one place, the columns that changed, and what to do when
 * a bandmate saved the same song meanwhile.
 */

const song = {
  id: 'song-1',
  band_id: 'band-1',
  title: 'Ferry Lights',
  artist: 'Theo Castellan',
  key: 'C',
  bpm: 120,
  time_signature: '4/4',
  count_in_bars: 1,
  pickup_beats: 0,
  backing_track: false,
  duration_seconds: 192,
  status: 'ready',
  priority: 'normal',
  genre: 'Soul',
  lyrics: '# Verse\n[C]Ferry lights a[F]cross the water',
  notes: 'Slow intro\nChords: https://tabs.example.com/ferry',
  audio_url: 'sb://song-files/band-1/0b1c2d3e-0000-4000-8000-000000000001-ferry-lights.mp3',
  chart_url: null,
  youtube_url: null,
  spotify_id: null,
  chord_chart: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-20T10:00:00.123456+00:00',
} as unknown as Song;

const edit = (patch: Partial<SongDraft>): SongDraft => ({ ...draftOf(song), ...patch });

describe('the draft', () => {
  it('opens with what the song has, and nothing changed', () => {
    const d = draftOf(song);
    expect(d).toMatchObject({ title: 'Ferry Lights', artist: 'Theo Castellan', bpm: '120', timeSignature: '4/4', countInBars: 1, bandNotes: 'Slow intro', chordsUrl: 'https://tabs.example.com/ferry' });
    expect(draftChanges(song, d)).toEqual({});
  });

  it('tempo, time signature and count-in change together (case 41)', () => {
    expect(draftChanges(song, edit({ bpm: '133', timeSignature: '6/8', countInBars: 2 }))).toEqual({ bpm: 133, time_signature: '6/8', count_in_bars: 2 });
  });

  it('band notes and the chords link are one column, written as one', () => {
    expect(draftChanges(song, edit({ bandNotes: 'Start on the bass' }))).toEqual({ notes: 'Start on the bass\nChords: https://tabs.example.com/ferry' });
    expect(draftChanges(song, edit({ chordsUrl: '' }))).toEqual({ notes: 'Slow intro' });
  });

  it('status is part of the same draft', () => {
    expect(draftChanges(song, edit({ status: 'learning' }))).toEqual({ status: 'learning' });
  });
});

describe('what the band wrote on the song (songs.band_marks)', () => {
  const signed = { ...song, band_marks: { signs: [{ a: 'ferry lights across the water|0|2', w: 'across', l: 1, t: 'Build' }] } } as Song;
  it('opened and closed: nothing to write', () => expect(draftChanges(signed, draftOf(signed))).toEqual({}));
  it('a line added above: the signs are saved with the words they are on', () => {
    const lyrics = song.lyrics!.replace('# Verse\n', '# Verse\nSalt on the rail\n');
    expect(draftChanges(signed, { ...draftOf(signed), lyrics })).toEqual({ lyrics, band_marks: { signs: [{ a: 'ferry lights across the water|0|2', w: 'across', l: 2, t: 'Build' }] } });
  });
  it('read by an app that never heard of them: the words are saved, and nothing is said of the signs', () => {
    const lyrics = song.lyrics!.replace('water', 'bay');
    expect(draftChanges(song, edit({ lyrics }))).toEqual({ lyrics });
  });
  it('a sign each, on the same song: both stay', () => {
    const mine = { ...draftOf(signed), marks: { signs: [...draftOf(signed).marks!.signs!, { a: 'verse|0|-1', w: 'ferry lights across the water', l: 0, t: 'Soft' }] } };
    const theirs = { ...signed, updated_at: 't2', band_marks: { ...(signed as { band_marks?: object }).band_marks, names: { bv: 'Theo' } } } as Song;
    const { draft, conflicts } = mergeWithTheirs(signed, mine, theirs, 'Chords');
    expect(conflicts).toEqual([]);
    expect(draft.marks).toMatchObject({ names: { bv: 'Theo' }, signs: [{ t: 'Build' }, { t: 'Soft' }] });
  });
});

describe('a bandmate saved first (case 251)', () => {
  const theirs = (patch: Partial<Song>) => ({ ...song, ...patch, updated_at: '2026-12-20T10:05:00.000000+00:00' }) as Song;

  it('their other fields stay: only my changed columns are written', () => {
    const r = mergeWithTheirs(song, edit({ bpm: '133' }), theirs({ key: 'D' }));
    expect(r.conflicts).toEqual([]);
    expect(r.write).toEqual({ bpm: 133 });
  });

  it('my chords link and their band note are both kept', () => {
    const r = mergeWithTheirs(song, edit({ chordsUrl: 'https://tabs.example.com/ferry-v2' }), theirs({ notes: 'Start on the bass\nChords: https://tabs.example.com/ferry' }));
    expect(r.conflicts).toEqual([]);
    expect(r.write).toEqual({ notes: 'Start on the bass\nChords: https://tabs.example.com/ferry-v2' });
  });

  it('both changed the band notes: asked, with both texts', () => {
    const r = mergeWithTheirs(song, edit({ bandNotes: 'Slow intro, 2 bars' }), theirs({ notes: 'Start on the bass\nChords: https://tabs.example.com/ferry' }));
    expect(r.conflicts).toEqual([{ field: 'bandNotes', mine: 'Slow intro, 2 bars', theirs: 'Start on the bass' }]);
  });

  it('the same change on both sides is no conflict', () => {
    const r = mergeWithTheirs(song, edit({ bpm: '133' }), theirs({ bpm: 133 }));
    expect(r.conflicts).toEqual([]);
    expect(r.write).toEqual({});
  });

  it('Keep both puts their notes first, then mine, once', () => {
    expect(keepBothNotes('Slow intro', 'Start on the bass')).toBe('Start on the bass\nSlow intro');
    expect(keepBothNotes('Start on the bass', 'Start on the bass')).toBe('Start on the bass');
  });
});

describe('structure rows (Expert, case 36)', () => {
  it('a chart: each section with its bars and chords', () => {
    const chart = {
      v: 1,
      source: 'ireal',
      title: 'Ferry Lights',
      sections: [
        { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }, { chords: ['C'] }, { chords: ['F'] }, { chords: ['G'] }, { chords: ['C'] }] },
        { label: 'Chorus', bars: [{ chords: ['A-'] }, { chords: ['F'] }, { chords: ['C'] }, { chords: ['G'] }] },
      ],
    } as never;
    const rows = structureRows('', chart);
    expect(rows.map((r) => [r.name, r.bars, r.chords.join(' ')])).toEqual([
      ['Verse', 8, 'C F G C'],
      ['Chorus', 4, 'Am F C G'],
    ]);
  });

  it('no chart: the lyrics sections, their lines and chords', () => {
    const rows = structureRows('# Verse\n[C]Ferry lights a[F]cross the water\n[G]Staten Island [C]fading slow\n\n# Chorus\n[Am]Hold the [F]line', null);
    expect(rows.map((r) => [r.name, r.bars, r.lines, r.chords.join(' ')])).toEqual([
      ['Verse', null, 2, 'C F G C'],
      ['Chorus', null, 1, 'Am F'],
    ]);
  });
});

describe('a save writes only what was changed', () => {
  it('links stored with spaces or in another form are not tidied by another field’s save', () => {
    const stored = {
      id: 's', band_id: 'b', title: 'Ferry Lights', status: 'ready',
      audio_url: ' https://drive.example.com/demo ', chart_url: 'https://EXAMPLE.com/a b.pdf', youtube_url: 'HTTPS://youtu.be/abc ',
    } as never;
    expect(draftChanges(stored, { ...draftOf(stored), artist: 'June Calloway' })).toEqual({ artist: 'June Calloway' });
    expect(draftChanges(stored, { ...draftOf(stored), youtubeUrl: 'https://youtu.be/def' })).toEqual({ youtube_url: 'https://youtu.be/def' });
  });
});
