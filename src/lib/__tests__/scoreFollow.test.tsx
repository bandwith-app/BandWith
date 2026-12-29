// The screens: the score moved by what is measured, the song a reader measures against, and the anchor an editor sends.
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ reads: [] as unknown[], row: null as unknown, kept: null as unknown, saved: [] as unknown[], rpc: [] as Record<string, unknown>[], anchor: null as unknown, refuses: (_args: Record<string, unknown>): boolean => false }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => ({
    select: (cols: string) => ({
      eq: (_c: string, id: string) => ({
        maybeSingle: () => {
          h.reads.push([table, cols, id]);
          return Promise.resolve({ data: table === 'song_scores' ? { anchor: h.anchor } : h.row, error: null });
        },
      }),
    }),
  });
  const storage = { from: () => ({ upload: () => Promise.resolve({ error: null }), remove: () => Promise.resolve({ error: null }) }) };
  return { supabase: { from, storage, rpc: (_fn: string, args: Record<string, unknown>) => (h.rpc.push(args), Promise.resolve(h.refuses(args) ? { data: null, error: { code: '23514', message: 'song_scores_form_check' } } : { data: { unused: [] }, error: null })) }, isDemoMode: false };
});
vi.mock('@/lib/flags', async (real) => ({ ...(await real<typeof import('@/lib/flags')>()), useBandFlag: () => true }));
vi.mock('@/lib/songBand', () => ({ useSongBand: () => ({ isAdmin: true, selectedBand: { id: 'b1', members: [] } }), useOnlyMine: () => false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/practiceOpen', () => ({ keptSong: () => Promise.resolve(h.kept) }));
vi.mock('@/lib/score/store', async (real) => ({ ...(await real<typeof import('@/lib/score/store')>()), useSongScore: () => null }));

import { useScoreParts } from '@/app/components/songs/editor/ScoreParts';
import { bandScore, withScore } from '@/lib/score/stage';
import { scoreFromRow } from '@/lib/score/store';
import { useSongNow } from '@/lib/score/useSongNow';
import { closeLyrics, openLyrics, useLyricsDoc, type LyricsDoc } from '@/lib/lyrics';
import { saveScore } from '@/lib/services/songScores';
import { prefersFlats, transposeChord, transposeKey } from '@/lib/transpose';
import type { SongChart } from '@/lib/ireal';
import type { SongScore } from '@/lib/score/parts';
import type { SongDraft } from '@/lib/songDraft';
import type { SongEdit } from '@/app/components/songs/useSongEdit';

afterEach(() => {
  cleanup();
  h.reads = [];
  h.row = null;
  h.kept = null;
  h.rpc = [];
  h.anchor = null;
  h.refuses = () => false;
});

const chart = (...chords: string[]) => ({ title: 't', composer: '', style: '', sections: [{ label: 'A', bars: chords.map((c) => ({ chords: [c] })) }] }) as unknown as SongChart;
const form = { measures: [0, 1], chart: { ...chart('F', 'Bb', 'C7/E'), key: 'F' } };
const score = { songId: 's1', bandId: 'b1', parts: [], form, players: {} } as unknown as SongScore;
const chords = (s: SongScore) => s.form!.chart.sections.flatMap((x) => x.bars.flatMap((b) => b.chords));

describe('the score as the band plays it', () => {
  it('the file as it is, the same object, when the chords are its own', () => {
    expect(bandScore(score, { key: 'F', chart: chart('F', 'Bb', 'C7') })).toBe(score);
    expect(bandScore(score, {})).toBe(score);
  });

  it('moved as far as the song’s chords are, its form’s chords with it', () => {
    const now = { key: 'G', chart: chart('G', 'C', 'D7') };
    const moved = bandScore(score, now);
    expect(moved.shift).toBe(2);
    expect(chords(moved)).toEqual(['G', 'C', 'D7/F#']);
    expect(bandScore(score, { ...now })).toBe(moved);
  });

  it('says which key the notes are in, only when it isn’t the song’s', () => {
    expect(bandScore(score, { key: 'F', chart: chart('F', 'Bb', 'C7') }).notesIn).toBeUndefined();
    // The relative minor is the same signature.
    expect(bandScore(score, { key: 'Dm' }).notesIn).toBeUndefined();
    expect(bandScore(score, { key: 'G', chart: chart('G', 'C', 'D7') }).notesIn).toBeUndefined();
    // Chords in A over notes left in F: the chart is another part of the song.
    expect(bandScore(score, { key: 'A', chart: chart('A', 'E') }).notesIn).toBe('F');
    expect(bandScore(score, { chart: chart('A', 'E') }).notesIn).toBeUndefined();
    const bare = { ...score, form: { measures: [], chart: chart() } } as SongScore;
    expect(bandScore(bare, { key: 'A' }).notesIn).toBeUndefined();
  });

  it('in Live, from the song’s own key and chords: a gig’s key is the reader’s move', () => {
    const scores = new Map([['s1', { ...score, form: null, anchor: { key: 'F', chart: [], lyrics: [] } } as SongScore]]);
    expect(withScore({ songId: 's1', key: 'A', ownKey: 'F' }, scores).digital?.shift).toBeUndefined();
    expect(withScore({ songId: 's1', key: 'G' }, scores).digital?.shift).toBe(2);
  });

  it('notes left behind carry the file’s chords, never the song’s in another key', () => {
    const anchored = { ...score, anchor: { key: 'F', chart: ['F', 'Bb', 'C7/E'], lyrics: [] } } as SongScore;
    expect(bandScore(anchored, { key: 'F', chart: chart('F', 'Bb', 'C7') }).ownChords).toBeUndefined();
    expect(bandScore(anchored, { key: 'G', chart: chart('G', 'C', 'D7') }).ownChords).toBeUndefined();
    expect(bandScore(anchored, { key: 'A', chart: chart('A', 'E') }).ownChords).toBe(true);
    // The label says the notes' key, the chords another.
    expect(bandScore(anchored, { key: 'F', chart: chart('G', 'C', 'D7') }).ownChords).toBe(true);
    const bare = { ...score, form: { measures: [], chart: { ...chart(), key: 'F' } }, anchor: { key: 'F', chart: ['F', 'Bb', 'C'], lyrics: [] } } as SongScore;
    expect(bandScore(bare, { key: 'F', chart: chart('G', 'C', 'D') }).ownChords).toBe(true);
  });

  it('a song with no key of its own has its chart’s', () => {
    expect(bandScore(score, { key: '', chart: { ...chart('A', 'E'), key: 'A' } }).notesIn).toBe('F');
  });

  it('a row’s anchor is read in its shape only', () => {
    const row = { song_id: 's1', band_id: 'b1', path: 'p', parts: [] };
    expect(scoreFromRow({ ...row, anchor: { key: 'F', chart: ['F'], lyrics: [] } }).anchor).toEqual({ key: 'F', chart: ['F'], lyrics: [] });
    expect(scoreFromRow({ ...row, anchor: { key: 'F', chart: 'F' } })).not.toHaveProperty('anchor');
    expect(scoreFromRow(row)).not.toHaveProperty('anchor');
  });
});

describe('the song a reader measures against', () => {
  const reading = (doc: Partial<LyricsDoc>) => {
    const out = renderHook(() => {
      const now = useLyricsDoc();
      return useSongNow(now, true);
    });
    act(() => openLyrics({ songId: 's1', title: 't', lyrics: '', ...doc }));
    return out;
  };
  afterEach(() => act(() => closeLyrics()));

  it('opened without its chart, it is read', async () => {
    h.row = { key: 'G', chord_chart: chart('G'), lyrics: '[G]la' };
    const { result } = reading({});
    await waitFor(() => expect(result.current?.key).toBe('G'));
  });

  it('not before it is here: nothing is measured from the words alone', async () => {
    const { result } = reading({ bandId: 'b1', lyrics: '[G]la' });
    expect(result.current).toBeNull();
    await waitFor(() => expect(h.reads).toHaveLength(1));
    expect(result.current).toBeNull();
  });

  it('with no server, the copy kept on this device', async () => {
    h.kept = { key: 'D', chord_chart: null, lyrics: '[D]la' };
    const { result } = reading({ bandId: 'b1' });
    await waitFor(() => expect(result.current).toEqual({ key: 'D', chart: null, lyrics: '[D]la' }));
  });

  it('saved since it was opened, the reader’s own copy is what changes: key, chart and words together', async () => {
    const { result } = renderHook(() => {
      const doc = useLyricsDoc();
      return { doc, now: useSongNow(doc, true) };
    });
    act(() => openLyrics({ songId: 's1', title: 't', songKey: 'F', chart: chart('F'), lyrics: 'x' }));
    h.row = { key: 'G', chord_chart: chart('G'), lyrics: 'y' };
    act(() => void window.dispatchEvent(new CustomEvent('bw:song-saved', { detail: { id: 's1' } })));
    await waitFor(() => expect(result.current.doc?.songKey).toBe('G'));
    expect(result.current.doc?.lyrics).toBe('y');
    expect(result.current.now).toEqual({ key: 'G', chart: result.current.doc?.chart, lyrics: 'y' });
    act(() => closeLyrics());
  });

  it('opened with them, or with no score, nothing is asked', () => {
    const { result } = renderHook(() => useSongNow({ songId: 's1', songKey: 'F', chart: null, lyrics: 'x' }, true));
    expect(result.current).toEqual({ key: 'F', chart: null, lyrics: 'x' });
    renderHook(() => useSongNow({ songId: 's1', lyrics: '' }, false));
    expect(h.reads).toEqual([]);
  });
});

describe('a file picked in the editor', () => {
  it('keeps the song as it was at the pick, also after a transpose and the parts opened again', async () => {
    const file = { parts: [{ id: 'P1', name: 'Voice' }], form: { chart: { sections: [] }, measures: [] } };
    const picked = { key: 'F', chart: [], lyrics: ['F', 'C'] };
    let draft = { title: 'Night Ferry', key: 'G', bpm: '', timeSignature: '', chart: null, lyrics: '[G]Night [D]ferry', digital: { file, players: {}, on: null, anchor: picked } } as unknown as SongDraft;
    const Editor = () => {
      const parts = useScoreParts({ edit: { draft, setDraft: (next: (d: SongDraft) => SongDraft) => (draft = next(draft)), loaded: { id: 's1', band_id: 'b1', title: 'Night Ferry' } } as unknown as SongEdit })!;
      return <>{parts.row}{parts.sheet}</>;
    };
    render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: 'Who plays what' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add to the song' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add to the song' })).toBeNull());
    expect(draft.digital?.anchor).toEqual(picked);
  });

  it('it goes up with the file, and the anchor kept is the database’s', async () => {
    const sent = { key: 'F', chart: ['F'], lyrics: [] };
    h.anchor = sent;
    const res = await saveScore('me', 'b1', 's1', { xml: '<a/>', fileName: 'a.musicxml', parts: [], form: { chart: chart('F'), measures: [0] } } as never, { source: 'file', players: {}, anchor: sent });
    expect((h.rpc[0].p_form as { anchor: unknown }).anchor).toEqual(sent);
    expect(res.score?.anchor).toEqual(sent);
  });
});

describe('a key in A minor', () => {
  it('writes Bb and Eb, and keeps the sharps of its own notes', () => {
    const flats = prefersFlats('Gm', 2);
    expect(transposeKey('Gm', 2)).toBe('Am');
    expect(transposeChord('G#maj7', 2, flats)).toBe('Bbmaj7');
    expect(transposeChord('Db', 2, flats)).toBe('Eb');
    expect(transposeChord('D7/F#', 2, flats)).toBe('E7/G#');
    expect(transposeChord('B', 2, flats)).toBe('C#');
    expect(transposeChord('E', 2, flats)).toBe('F#');
  });
});

describe('a form at the size limit', () => {
  it('the anchor is left out rather than the save fail', async () => {
    h.refuses = (args) => 'anchor' in (args.p_form as object);
    const file = { xml: '<score-partwise/>', fileName: 'a.musicxml', parts: [], form } as never;
    const saved = await saveScore('me', 'b1', 's1', file, { source: 'file', players: {}, anchor: { key: 'F', chart: [], lyrics: [] } });
    expect(saved.problem).toBeNull();
    expect(h.rpc).toHaveLength(2);
    expect(h.rpc[1].p_form).toEqual(form);
  });
});
