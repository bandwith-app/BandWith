import { describe, it, expect } from 'vitest';
import sql202 from '../../../../supabase/migrations/202_live_v2_arrangements.sql?raw';
import sql201 from '../../../../supabase/migrations/201_live_v2_song_cues.sql?raw';
import { EXTRA_SONG_COLUMNS } from '../../livePack';

const sql = sql202.replace(/--.*$/gm, '');
const cols = (list: string) => list.split(',').map((c) => c.trim()).sort();

const watched = (src: string) => {
  const m = src.replace(/--.*$/gm, '').match(/CREATE TRIGGER bw_live_pack_song\s+AFTER UPDATE ON public\.songs\s+FOR EACH ROW\s+WHEN \(([\s\S]*?)\)\s+EXECUTE FUNCTION public\.bw_trg_live_pack_song\(\)/);
  return [...(m?.[1] ?? '').matchAll(/OLD\.(\w+) IS DISTINCT FROM NEW\.\1/g)].map((x) => x[1]);
};

describe('202 live v2: arrangements (plan S3)', () => {
  it('adds songs.arrangement and setlist_songs.arrangement, additive and checked', () => {
    expect(sql).toMatch(/ALTER TABLE public\.songs ADD COLUMN IF NOT EXISTS arrangement jsonb;/);
    expect(sql).toMatch(/ALTER TABLE public\.setlist_songs ADD COLUMN IF NOT EXISTS arrangement jsonb;/);
    expect(sql).toMatch(/songs_arrangement_shape[\s\S]*?jsonb_typeof\(arrangement\) = 'object'[\s\S]*?octet_length\(arrangement::text\) <= 8192/);
    expect(sql).toMatch(/setlist_songs_arrangement_shape[\s\S]*?jsonb_typeof\(arrangement\) = 'object'[\s\S]*?octet_length\(arrangement::text\) <= 8192/);
    expect(sql).toMatch(/^\s*BEGIN;/m);
    expect(sql).toMatch(/^\s*COMMIT;/m);
  });

  it('grants the new columns by name, nothing to anon', () => {
    const songs = sql.match(/GRANT SELECT \(([^)]+)\)[^;]*?ON public\.songs TO authenticated/);
    expect(cols(songs?.[1] ?? '')).toEqual(['arrangement']);
    const setlist = sql.match(/GRANT SELECT \(([^)]+)\)[^;]*?ON public\.setlist_songs TO authenticated/);
    expect(cols(setlist?.[1] ?? '')).toEqual(['arrangement']);
    expect(sql).not.toMatch(/TO anon/);
  });

  it("re-creates 201's refresh trigger with the arrangement: every song column the live pack reads refreshes the members' packs", () => {
    const before = watched(sql201);
    expect(before.length).toBeGreaterThan(15);
    const after = watched(sql);
    for (const c of [...before, 'arrangement']) expect(after).toContain(c);
    // Later columns: the migration that adds them re-creates the trigger (liveTempoMapMigration.test.ts).
    const LATER = ['tempo_map', 'track_arrangement', 'band_marks', 'score_shift'];
    for (const c of cols(EXTRA_SONG_COLUMNS).filter((c) => !LATER.includes(c))) expect(after).toContain(c);
    expect(sql.indexOf('DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs')).toBeGreaterThan(sql.indexOf('ADD COLUMN IF NOT EXISTS arrangement'));
    expect(sql.indexOf('CREATE TRIGGER bw_live_pack_song')).toBeLessThan(sql.lastIndexOf('COMMIT;'));
  });
});
