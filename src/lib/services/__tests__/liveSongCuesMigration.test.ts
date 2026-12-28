import { describe, it, expect } from 'vitest';
import sql201 from '../../../../supabase/migrations/201_live_v2_song_cues.sql?raw';
import sql171 from '../../../../supabase/migrations/171_song_tempo_count_in.sql?raw';
import { EXTRA_SONG_COLUMNS } from '../../livePack';

const sql = sql201.replace(/--.*$/gm, '');
const cols = (list: string) => list.split(',').map((c) => c.trim()).sort();

const watched = (src: string) => {
  const m = src.replace(/--.*$/gm, '').match(/CREATE TRIGGER bw_live_pack_song\s+AFTER UPDATE ON public\.songs\s+FOR EACH ROW\s+WHEN \(([\s\S]*?)\)\s+EXECUTE FUNCTION public\.bw_trg_live_pack_song\(\)/);
  return [...(m?.[1] ?? '').matchAll(/OLD\.(\w+) IS DISTINCT FROM NEW\.\1/g)].map((x) => x[1]);
};

describe('201 live v2: song cues', () => {
  it('adds the columns, additive and checked', () => {
    expect(sql).toMatch(/ALTER TABLE public\.songs ADD COLUMN IF NOT EXISTS first_downbeat_ms integer;/);
    expect(sql).toMatch(/ALTER TABLE public\.songs ADD COLUMN IF NOT EXISTS start_cue jsonb;/);
    expect(sql).toMatch(/ALTER TABLE public\.setlist_songs ADD COLUMN IF NOT EXISTS start_cue jsonb;/);
    expect(sql).toMatch(/first_downbeat_ms >= 0 AND first_downbeat_ms <= 600000/);
    expect(sql).toMatch(/songs_start_cue_shape[\s\S]*?octet_length\(start_cue::text\) <= 2048/);
    expect(sql).toMatch(/setlist_songs_start_cue_shape[\s\S]*?octet_length\(start_cue::text\) <= 2048/);
    expect(sql).toMatch(/^\s*BEGIN;/m);
    expect(sql).toMatch(/^\s*COMMIT;/m);
  });

  it('grants every new column by name (as 171 and 172 do), nothing to anon', () => {
    const songs = sql.match(/GRANT SELECT \(([^)]+)\)[^;]*?ON public\.songs TO authenticated/);
    expect(cols(songs?.[1] ?? '')).toEqual(['first_downbeat_ms', 'start_cue']);
    const setlist = sql.match(/GRANT SELECT \(([^)]+)\)[^;]*?ON public\.setlist_songs TO authenticated/);
    expect(cols(setlist?.[1] ?? '')).toEqual(['start_cue']);
    expect(sql).not.toMatch(/TO anon/);
  });

  it('the live pack reads exactly the columns that exist', () => {
    const extra = cols(EXTRA_SONG_COLUMNS);
    for (const c of ['first_downbeat_ms', 'start_cue', 'notes', 'vocal_parts']) expect(extra).toContain(c);
  });

  it("re-creates the live-pack refresh trigger: a song's note, voice parts (172), downbeat or cue changing refreshes the members' packs", () => {
    const before = watched(sql171);
    expect(before.length).toBeGreaterThan(10);
    const after = watched(sql);
    for (const c of [...before, 'notes', 'vocal_parts', 'first_downbeat_ms', 'start_cue']) expect(after).toContain(c);
    // Every song column the live pack read at 201 refreshes it (later ones: the
    // migration that adds them re-creates the trigger, liveArrangementsMigration.test.ts).
    const LATER = ['arrangement', 'tempo_map', 'track_arrangement', 'band_marks', 'score_shift'];
    for (const c of cols(EXTRA_SONG_COLUMNS).filter((c) => !LATER.includes(c))) expect(after).toContain(c);
    expect(sql.indexOf('DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs')).toBeGreaterThan(sql.indexOf('ADD COLUMN IF NOT EXISTS start_cue'));
    expect(sql.indexOf('CREATE TRIGGER bw_live_pack_song')).toBeLessThan(sql.lastIndexOf('COMMIT;'));
  });
});
