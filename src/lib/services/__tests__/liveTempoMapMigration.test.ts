import { describe, it, expect } from 'vitest';
import sql203 from '../../../../supabase/migrations/203_live_v2_tempo_map.sql?raw';
import sql202 from '../../../../supabase/migrations/202_live_v2_arrangements.sql?raw';
import { EXTRA_SONG_COLUMNS } from '../../livePack';

const sql = sql203.replace(/--.*$/gm, '');
const cols = (list: string) => list.split(',').map((c) => c.trim()).sort();

const watched = (src: string) => {
  const m = src.replace(/--.*$/gm, '').match(/CREATE TRIGGER bw_live_pack_song\s+AFTER UPDATE ON public\.songs\s+FOR EACH ROW\s+WHEN \(([\s\S]*?)\)\s+EXECUTE FUNCTION public\.bw_trg_live_pack_song\(\)/);
  return [...(m?.[1] ?? '').matchAll(/OLD\.(\w+) IS DISTINCT FROM NEW\.\1/g)].map((x) => x[1]);
};

describe('203 live v2: tempo map (plan part T)', () => {
  it('adds songs.tempo_map, additive, an object of at most 32 KB', () => {
    expect(sql).toMatch(/ALTER TABLE public\.songs ADD COLUMN IF NOT EXISTS tempo_map jsonb;/);
    expect(sql).toMatch(/songs_tempo_map_shape[\s\S]*?jsonb_typeof\(tempo_map\) = 'object'[\s\S]*?octet_length\(tempo_map::text\) <= 32768/);
    expect(sql).toMatch(/^\s*BEGIN;/m);
    expect(sql).toMatch(/^\s*COMMIT;/m);
  });

  it('grants the column by name to authenticated, nothing to anon', () => {
    const songs = sql.match(/GRANT SELECT \(([^)]+)\)[^;]*?ON public\.songs TO authenticated/);
    expect(cols(songs?.[1] ?? '')).toEqual(['tempo_map']);
    expect(sql).toMatch(/UPDATE \(tempo_map\)/);
    expect(sql).not.toMatch(/TO anon/);
  });

  it("re-creates 202's refresh trigger with the tempo map: every song column the live pack reads refreshes the members' packs", () => {
    const before = watched(sql202);
    expect(before).toContain('arrangement');
    const after = watched(sql);
    for (const c of [...before, 'tempo_map']) expect(after).toContain(c);
    // Later columns: the migration that adds them re-creates the trigger (liveTrackSectionsMigration.test.ts).
    const LATER = ['track_arrangement', 'band_marks', 'score_shift'];
    for (const c of cols(EXTRA_SONG_COLUMNS).filter((c) => !LATER.includes(c))) expect(after).toContain(c);
    expect(sql.indexOf('DROP TRIGGER IF EXISTS bw_live_pack_song ON public.songs')).toBeGreaterThan(sql.indexOf('ADD COLUMN IF NOT EXISTS tempo_map'));
    expect(sql.indexOf('CREATE TRIGGER bw_live_pack_song')).toBeLessThan(sql.lastIndexOf('COMMIT;'));
  });
});
