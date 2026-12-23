/**
 * The song editor's one Save (Dec 20 feedback, block 3: cases 41, 42, 251):
 * every change in one update, written only over the song as loaded; a
 * bandmate's save meanwhile is kept, and a field both changed comes back as a
 * conflict with who saved it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Song } from '@/lib/services/songs';

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  row: null as Row | null,
  updates: [] as { changes: Row; at: unknown }[],
  /** Simulates RLS: the update matches no row. */
  refuse: false,
  failSelectWithUpdatedBy: false,
  /** The read of the stored timing: ms to answer, or an error. */
  timingReadMs: 0,
  timingReadFails: false,
}));

vi.mock('@/lib/supabase', () => {
  const from = () => ({
    update: (changes: Row) => {
      const f: { id?: unknown; at?: unknown } = {};
      const q = {
        eq: (col: string, v: unknown) => {
          if (col === 'id') f.id = v;
          if (col === 'updated_at') f.at = v;
          return q;
        },
        is: () => q,
        select: async () => {
          db.updates.push({ changes, at: f.at });
          if (db.refuse || !db.row || db.row.updated_at !== f.at) return { data: [], error: null };
          db.row = { ...db.row, ...changes, updated_at: `${db.row.updated_at}+` };
          return { data: [{ id: db.row.id, updated_at: db.row.updated_at }], error: null };
        },
      };
      return q;
    },
    select: (cols: string) => ({
      eq: () => ({
        maybeSingle: async () => {
          if (db.failSelectWithUpdatedBy && cols.includes('updated_by')) return { data: null, error: { message: 'column songs.updated_by does not exist' } };
          if (cols.includes('line_timing') && !cols.includes('title')) {
            if (db.timingReadFails) return { data: null, error: { message: 'Failed to fetch' } };
            if (db.timingReadMs) await new Promise((r) => setTimeout(r, db.timingReadMs));
          }
          return { data: db.row, error: null };
        },
      }),
    }),
  });
  return { supabase: { from } };
});
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: vi.fn(async () => {}) }));
vi.mock('@/lib/services/songFiles', async (orig) => ({ ...(await orig<object>()), removeSongFiles: vi.fn(async () => {}) }));

import { saveSongDraft } from '@/lib/songDraftSave';
import { draftOf } from '@/lib/songDraft';
import { NotSavedError } from '@/lib/saveAction';
import { audioKey } from '@/lib/tempoMap';
import { timingFromBars, validLineTiming } from '@/lib/lineTiming';
import { rowThenLines } from '@/lib/__fixtures__/liveReadySongs';

const song = (over: Partial<Song> = {}): Song =>
  ({
    id: 's1',
    band_id: 'b1',
    title: 'Ferry Lights',
    artist: 'June C.',
    status: 'ready',
    lyrics: '[Verse]\n[C]Ferry lights on the [F]Hudson',
    notes: 'Capo 2 on acoustic.',
    bpm: 120,
    time_signature: '4/4',
    count_in_bars: 1,
    updated_at: 't1',
    ...over,
  }) as Song;

beforeEach(() => {
  db.row = null;
  db.updates = [];
  db.refuse = false;
  db.failSelectWithUpdatedBy = false;
  db.timingReadMs = 0;
  db.timingReadFails = false;
});

describe('saveSongDraft', () => {
  it('writes tempo, time signature and count-in in one update, over the song as loaded (case 41)', async () => {
    const loaded = song();
    db.row = { ...loaded };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), bpm: '133', timeSignature: '6/8', countInBars: 2 });
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0].at).toBe('t1');
    expect(db.updates[0].changes).toMatchObject({ bpm: 133, time_signature: '6/8', count_in_bars: 2 });
    expect(res.saved).toMatchObject({ bpm: 133, time_signature: '6/8', count_in_bars: 2 });
  });

  it('only the status changed, and a bandmate set another one meanwhile: asked, not written over (review 12-22)', async () => {
    const loaded = song({ status: 'suggested' });
    db.row = { ...loaded, status: 'ready', updated_at: 't2' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), status: 'learning' });
    expect(res.conflict?.conflicts).toMatchObject([{ field: 'status', mine: 'learning', theirs: 'ready' }]);
    expect(db.updates).toHaveLength(0);
    // Nobody else touched it: nothing to ask.
    db.row = { ...loaded };
    expect((await saveSongDraft(loaded, { ...draftOf(loaded), status: 'learning' })).saved?.id).toBe('s1');
  });

  it('writes nothing when nothing changed', async () => {
    const loaded = song();
    db.row = { ...loaded };
    const res = await saveSongDraft(loaded, draftOf(loaded));
    expect(db.updates).toHaveLength(0);
    expect(res.saved?.id).toBe('s1');
  });

  it('leaves the status to the repertoire', async () => {
    const loaded = song();
    db.row = { ...loaded };
    await saveSongDraft(loaded, { ...draftOf(loaded), status: 'learning', title: 'Ferry Lights (live)' });
    expect(db.updates[0].changes).not.toHaveProperty('status');
  });

  it('a bandmate saved another field meanwhile: theirs stays, mine goes over it', async () => {
    const loaded = song();
    db.row = { ...loaded, notes: 'Start on the bass', updated_at: 't2', updated_by: 'marta' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), bpm: '133' });
    expect(res.conflict).toBeUndefined();
    expect(db.updates.map((u) => u.at)).toEqual(['t1', 't2']);
    expect(db.updates[1].changes).toEqual({ bpm: 133 });
    expect(db.row?.notes).toBe('Start on the bass');
  });

  it('both changed the band notes: nothing is written, the conflict says who (case 251)', async () => {
    const loaded = song();
    db.row = { ...loaded, notes: 'Start on the bass', updated_at: 't2', updated_by: 'marta' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), bandNotes: 'Slow intro' });
    expect(res.saved).toBeUndefined();
    expect(res.conflict?.by).toBe('marta');
    expect(res.conflict?.conflicts).toEqual([{ field: 'bandNotes', mine: 'Slow intro', theirs: 'Start on the bass' }]);
    expect(db.row?.notes).toBe('Start on the bass');
    expect(db.updates).toHaveLength(1);
  });

  it('a bandmate changed the status meanwhile: mine (untouched) takes theirs, never puts the old one back (review r2 H2)', async () => {
    const loaded = song();
    db.row = { ...loaded, status: 'learning', updated_at: 't2', updated_by: 'marta' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), title: 'Ferry Lights (live)' });
    expect(res.saved?.status).toBe('learning');
  });

  it('both changed the status (with another field): asked like any other field', async () => {
    const loaded = song();
    db.row = { ...loaded, status: 'learning', updated_at: 't2', updated_by: 'marta' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), status: 'suggested', bpm: '133' });
    expect(res.conflict?.conflicts).toEqual([{ field: 'status', mine: 'suggested', theirs: 'learning' }]);
  });

  it('their copy is compared in the editor\'s format: untouched JSON lyrics are not a conflict (review r2 M1)', async () => {
    const asText = (s: Song) => ({ ...s, lyrics: s.lyrics === '{"lines":["Hello again"]}' ? 'Hello again' : s.lyrics }) as Song;
    const loaded = asText(song({ lyrics: '{"lines":["Hello again"]}' }));
    db.row = { ...song({ lyrics: '{"lines":["Hello again"]}' }), notes: 'Start on the bass', updated_at: 't2' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), bpm: '133' }, 'Chords', asText);
    expect(res.conflict).toBeUndefined();
    expect(db.updates[1].changes).toEqual({ bpm: 133 });
  });

  it('without 285 (no updated_by column) the conflict still comes, with nobody named', async () => {
    db.failSelectWithUpdatedBy = true;
    const loaded = song();
    db.row = { ...loaded, notes: 'Start on the bass', updated_at: 't2' };
    const res = await saveSongDraft(loaded, { ...draftOf(loaded), bandNotes: 'Slow intro' });
    expect(res.conflict?.by).toBeNull();
  });

  it('a quiet refusal (no row written, nobody else saved) is never "Saved" (case 42)', async () => {
    const loaded = song();
    db.row = { ...loaded };
    db.refuse = true;
    await expect(saveSongDraft(loaded, { ...draftOf(loaded), bpm: '133' })).rejects.toBeInstanceOf(NotSavedError);
  });
});

describe('case 67: bar 1 belongs to its file', () => {
  const OLD = 'https://example.com/old-take.mp3';
  const NEW = 'https://example.com/new-take.mp3';
  const withBar1 = (over: Record<string, unknown> = {}) => song({ audio_url: OLD, first_downbeat_ms: 1200, ...over } as Partial<Song>);
  const swap = async (loaded: Song) => saveSongDraft(loaded, { ...draftOf(loaded), audio: { ref: '', file: null, link: NEW } });

  it('a new recording keeps bar 1 marked with the OLD file, in the same update', async () => {
    const loaded = withBar1();
    db.row = { ...loaded, tempo_map: null };
    await swap(loaded);
    expect(db.updates).toHaveLength(1);
    expect(db.updates[0].changes).toMatchObject({ audio_url: NEW, tempo_map: { v: 1, audio: audioKey(OLD), source: 'tap', segments: [] } });
  });

  it('an empty map counts as no map', async () => {
    const loaded = withBar1();
    db.row = { ...loaded, tempo_map: { segments: [] } };
    await swap(loaded);
    expect(db.updates[0].changes).toHaveProperty('tempo_map');
  });

  it('a real map, or a marker already there, is never overwritten', async () => {
    for (const map of [{ v: 1, audio: 'abcd1234', source: 'tap', segments: [] }, { v: 1, audio: audioKey(OLD), segments: [{ startBar: 1, bpm: 120 }] }]) {
      db.updates = [];
      const loaded = withBar1();
      db.row = { ...loaded, tempo_map: map };
      await swap(loaded);
      expect(db.updates[0].changes).not.toHaveProperty('tempo_map');
    }
  });

  it('no bar 1 set, no old recording, or the recording unchanged: nothing is written to the map', async () => {
    const noBar = song({ audio_url: OLD } as Partial<Song>);
    db.row = { ...noBar, tempo_map: null };
    await swap(noBar);
    expect(db.updates[0].changes).not.toHaveProperty('tempo_map');

    db.updates = [];
    const none = withBar1({ audio_url: null });
    db.row = { ...none, tempo_map: null };
    await swap(none);
    expect(db.updates[0].changes).not.toHaveProperty('tempo_map');

    db.updates = [];
    const same = withBar1();
    db.row = { ...same, tempo_map: null };
    await saveSongDraft(same, { ...draftOf(same), bpm: '133' });
    expect(db.updates[0].changes).not.toHaveProperty('tempo_map');
  });
});

describe('new words keep the line timing (case 40, from the editor)', () => {
  const LYRICS = rowThenLines.lyrics;
  const synced = timingFromBars(LYRICS, [0, 2, 2, 2, 2, 0, 2, 2], 4);
  const timed = (over: Partial<Song> = {}) => song({ lyrics: LYRICS, line_timing: synced, ...over } as Partial<Song>);

  it('one word changed: the timing goes with the words, in the same update', async () => {
    const s = timed();
    db.row = { ...s };
    const edited = LYRICS.replace('Every horn a little louder', 'Every bell a little louder');
    const res = await saveSongDraft(s, { ...draftOf(s), lyrics: edited });
    expect(db.updates).toHaveLength(1);
    expect(validLineTiming(db.updates[0].changes.line_timing, edited)).not.toBeNull();
    expect(validLineTiming(res.saved?.line_timing, edited)).not.toBeNull();
    expect(res.timing).toEqual({ kept: true, retap: [] });
  });

  it('a line added: the others keep their time, the new one is named to tap again', async () => {
    const s = timed();
    db.row = { ...s };
    const edited = LYRICS.replace('Calling everyone I know', 'Calling everyone I know\nOne more for the road');
    const res = await saveSongDraft(s, { ...draftOf(s), lyrics: edited });
    expect(res.timing?.retap).toHaveLength(1);
  });

  it('a bandmate saved another field meanwhile: the timing still follows my words', async () => {
    const s = timed();
    db.row = { ...s, artist: 'June Carver', updated_at: 't2' };
    const edited = LYRICS.replace('Every horn a little louder', 'Every bell a little louder');
    const res = await saveSongDraft(s, { ...draftOf(s), lyrics: edited });
    expect(db.updates).toHaveLength(2);
    expect(validLineTiming(db.updates[1].changes.line_timing, edited)).not.toBeNull();
    expect(res.saved?.artist).toBe('June Carver');
  });

  it('no timing on the song, or the words not changed: the timing is not written', async () => {
    const plain = timed({ line_timing: null } as Partial<Song>);
    db.row = { ...plain };
    await saveSongDraft(plain, { ...draftOf(plain), lyrics: `${LYRICS}\nMore` });
    const s = timed();
    db.row = { ...s };
    await saveSongDraft(s, { ...draftOf(s), title: 'Ferry Lights 2' });
    for (const u of db.updates) expect('line_timing' in u.changes).toBe(false);
  });

  it('a slow connection: Save waits for the stored timing instead of dropping it (words in chord rows)', async () => {
    db.timingReadMs = 2000;
    // Chords over the words: the editor holds these lyrics rewritten, so the timing it opened with can't be matched to them.
    const s = timed();
    db.row = { ...s };
    const held = { ...s, lyrics: LYRICS.replace(/^♪.*\n/gm, '') } as Song;
    const edited = held.lyrics!.replace('Every horn a little louder', 'Every bell a little louder');
    await saveSongDraft(held, { ...draftOf(held), lyrics: edited });
    expect(validLineTiming(db.updates[0].changes.line_timing, edited)).not.toBeNull();
  });

  it('the stored timing can’t be read: nothing is saved, for Try again, never the words without it', async () => {
    db.timingReadFails = true;
    const s = timed();
    db.row = { ...s };
    await expect(saveSongDraft(s, { ...draftOf(s), lyrics: LYRICS.replace('horn', 'bell') })).rejects.toBeTruthy();
    expect(db.updates).toHaveLength(0);
  });
});
