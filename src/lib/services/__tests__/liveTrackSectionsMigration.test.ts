import { describe, it, expect } from 'vitest';
import sql215 from '../../../../supabase/migrations/215_live_track_sections.sql?raw';
import sql203 from '../../../../supabase/migrations/203_live_v2_tempo_map.sql?raw';
import { EXTRA_SONG_COLUMNS } from '../../livePack';

const sql = sql215.replace(/--.*$/gm, '');
const cols = (list: string) => list.split(',').map((c) => c.trim()).sort();

const watched = (src: string) => {
  const m = src.replace(/--.*$/gm, '').match(/CREATE TRIGGER bw_live_pack_song\s+AFTER UPDATE ON public\.songs\s+FOR EACH ROW\s+WHEN \(([\s\S]*?)\)\s+EXECUTE FUNCTION public\.bw_trg_live_pack_song\(\)/);
  return [...(m?.[1] ?? '').matchAll(/OLD\.(\w+) IS DISTINCT FROM NEW\.\1/g)].map((x) => x[1]);
};

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): the sections on the song's track.
describe('215 the sections on the track (D4)', () => {
  it('adds songs.track_arrangement, additive, an object of at most 8 KB', () => {
    expect(sql).toMatch(/ALTER TABLE public\.songs ADD COLUMN IF NOT EXISTS track_arrangement jsonb;/);
    expect(sql).toMatch(/songs_track_arrangement_shape[\s\S]*?jsonb_typeof\(track_arrangement\) = 'object'[\s\S]*?octet_length\(track_arrangement::text\) <= 8192/);
    // The guard is tied to songs (a constraint of that name on another table doesn't skip it).
    expect(sql).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'songs_track_arrangement_shape' AND conrelid = 'public\.songs'::regclass\)/);
    expect(sql).toMatch(/^\s*BEGIN;/m);
    expect(sql).toMatch(/^\s*COMMIT;/m);
  });

  it('hardened for prod (SQL review of #455): a short lock wait, then PostgREST reloads its schema', () => {
    // Right after BEGIN: songs is busy; better to fail fast and retry than to queue every write behind the ALTER.
    expect(sql).toMatch(/^\s*BEGIN;\s*SET LOCAL lock_timeout = '5s';/m);
    // Before COMMIT: the API sees the new column at once.
    expect(sql).toMatch(/NOTIFY pgrst, 'reload schema';\s*COMMIT;/);
  });

  it('grants the column by name to authenticated, nothing to anon', () => {
    const songs = sql.match(/GRANT SELECT \(([^)]+)\)[^;]*?ON public\.songs TO authenticated/);
    expect(cols(songs?.[1] ?? '')).toEqual(['track_arrangement']);
    expect(sql).toMatch(/INSERT \(track_arrangement\), UPDATE \(track_arrangement\)/);
    expect(sql).not.toMatch(/TO anon/);
  });

  it("re-creates 203's refresh trigger with the track's sections: every song column the live pack reads refreshes the members' packs", () => {
    const before = watched(sql203);
    expect(before).toContain('tempo_map');
    const after = watched(sql);
    for (const c of [...before, 'track_arrangement']) expect(after).toContain(c);
    expect(cols(EXTRA_SONG_COLUMNS)).toContain('track_arrangement');
    // What a band writes on a song came later, with its own trigger (333).
    for (const c of cols(EXTRA_SONG_COLUMNS).filter((c) => c !== 'band_marks' && c !== 'score_shift')) expect(after).toContain(c);
    expect(sql.indexOf('DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs')).toBeGreaterThan(sql.indexOf('ADD COLUMN IF NOT EXISTS track_arrangement'));
    expect(sql.indexOf('CREATE TRIGGER bw_live_pack_song')).toBeLessThan(sql.lastIndexOf('COMMIT;'));
  });
});
