import { describe, expect, it } from 'vitest';
import sql215 from '../../../../supabase/migrations/215_live_track_sections.sql?raw';
import sql284 from '../../../../supabase/migrations/284_copy_song_to_band.sql?raw';
import sql326 from '../../../../supabase/migrations/326_my_songs_links.sql?raw';
import sql333 from '../../../../supabase/migrations/333_song_band_marks.sql?raw';
import sql346 from '../../../../supabase/migrations/346_song_score_shift.sql?raw';
import { EXTRA_SONG_COLUMNS } from '../../livePack';
import { songFullColumns } from '../songs';

const bare = (s: string) => s.replace(/--.*$/gm, '');
const sql = bare(sql333);
const watched = (src: string) =>
  [...(bare(src).match(/CREATE TRIGGER bw_live_pack_song\s+AFTER UPDATE ON public\.songs[\s\S]*?WHEN \(([\s\S]*?)\)\s+EXECUTE FUNCTION/)?.[1] ?? '').matchAll(/OLD\.(\w+) IS DISTINCT FROM NEW\.\1/g)].map((x) => x[1]);

// What it does is proved on a database: supabase/tests/song_band_marks.pglite.mjs.
describe('333 what a band writes on a song', () => {
  it('adds one column, no row is written', () => {
    expect(sql).toMatch(/^\s*BEGIN;\s*SET LOCAL lock_timeout = '5s';/m);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS band_marks jsonb;/);
    expect(sql).not.toMatch(/UPDATE public\.songs|DROP COLUMN|NOT NULL DEFAULT|TO anon/);
    expect(sql).toMatch(/GRANT SELECT \(band_marks\), INSERT \(band_marks\), UPDATE \(band_marks\) ON public\.songs TO authenticated;/);
  });
  it('the app reads it, and every column of the live pack still refreshes the phones', () => {
    expect(songFullColumns()).toContain('band_marks');
    const after = watched(sql);
    expect(after).toEqual([...watched(sql215), 'band_marks']);
    // Later columns: the migration that adds them re-creates the trigger (346).
    for (const c of EXTRA_SONG_COLUMNS.split(',').map((x) => x.trim()).filter((c) => c !== 'score_shift')) expect(after).toContain(c);
  });
  it('346 re-creates it with the score’s number: every column of the live pack refreshes the phones', () => {
    const after = watched(sql346);
    expect(after).toEqual([...watched(sql), 'score_shift']);
    for (const c of EXTRA_SONG_COLUMNS.split(',').map((x) => x.trim())) expect(after).toContain(c);
    expect(songFullColumns()).toContain('score_shift');
  });
  it('the lists it changes in the two copies are written there, twice each', () => {
    for (const s of [sql284, sql326]) {
      expect(bare(s).split('tempo_map, track_arrangement)').length - 1).toBe(1);
      expect(bare(s).split('tempo_map, track_arrangement\n').length - 1).toBe(1);
    }
  });
});
