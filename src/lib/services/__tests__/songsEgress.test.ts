import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Supabase egress (hub, 29 Nov): songs.tempo_map (203) can be 32 KB a row.
 * It is read only by the live pack and the tempo map review screen; the
 * song lists, the repertoire, search, the setlist editors and the song form
 * name their columns and leave it out.
 */
const db = vi.hoisted(() => ({
  selects: [] as { table: string; cols: string }[],
  missing: [] as string[],
}));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let cols = '';
    const q: any = {
      select: (c = '*') => {
        cols = c;
        db.selects.push({ table, cols: c });
        return q;
      },
      eq: () => q,
      neq: () => q,
      in: () => q,
      or: () => q,
      ilike: () => q,
      order: () => q,
      limit: () => q,
      range: () => q,
      not: () => q,
      single: async () => answer(),
      maybeSingle: async () => answer(),
      then: (res: (v: unknown) => void) => res(answer()),
    };
    const answer = () => {
      const gone = db.missing.find((c) => new RegExp(`\\b${c}\\b`).test(cols));
      return gone ? { data: null, error: { code: '42703', message: `column songs.${gone} does not exist` } } : { data: table === 'setlists' ? { id: 'sl-1' } : [], error: null };
    };
    return q;
  };
  return { supabase: { from }, getSafeUser: async () => ({ data: { user: { id: 'u1' } } }) };
});

import { getSetlist, getSong, getSongs, resetSongColumnsProbe, SONG_LIST_COLUMNS } from '../songs';

beforeEach(() => {
  db.selects = [];
  db.missing = [];
  resetSongColumnsProbe();
});

const songCols = () => db.selects.map((s) => (s.table === 'setlist_songs' ? (/song:songs\s*\(([^)]*)\)/.exec(s.cols)?.[1] ?? s.cols) : s.cols)).filter((c, i) => db.selects[i].table !== 'setlists');
const names = (cols: string) => cols.split(',').map((c) => c.trim());

describe('songs.tempo_map stays out of every song list (egress)', () => {
  it('the list columns leave it out', () => {
    expect(names(SONG_LIST_COLUMNS)).not.toContain('tempo_map');
  });

  it('getSongs, full or list, with a search or a status: never tempo_map, never *', async () => {
    await getSongs('band-1');
    await getSongs('band-1', { columns: 'list' });
    await getSongs('band-1', { search: 'Hudson' });
    await getSongs('band-1', { status: ['ready', 'learning'] });
    expect(db.selects).toHaveLength(4);
    for (const c of songCols()) {
      expect(c).not.toBe('*');
      expect(names(c)).not.toContain('tempo_map');
    }
  });

  it('the full columns still carry what the repertoire and the editors read', async () => {
    await getSongs('band-1');
    const full = names(songCols()[0]);
    for (const c of ['id', 'title', 'lyrics', 'chord_chart', 'notes', 'time_signature', 'count_in_bars', 'pickup_beats', 'backing_track', 'line_timing', 'vocal_parts', 'source', 'first_downbeat_ms', 'start_cue', 'arrangement'])
      expect(full).toContain(c);
  });

  it('a setlist with its songs, and one song for the form: no tempo_map either', async () => {
    await getSetlist('sl-1');
    await getSong('song-1');
    const [setlistSongs, song] = songCols();
    expect(names(setlistSongs)).not.toContain('tempo_map');
    expect(setlistSongs).not.toBe('*');
    expect(names(song)).not.toContain('tempo_map');
    expect(names(song)).toContain('lyrics');
  });

  it('a database without the newer columns yet (201/202 not applied): asked again without them, the list still loads', async () => {
    db.missing = ['start_cue', 'arrangement'];
    const { error } = await getSongs('band-1');
    expect(error).toBeNull();
    const last = names(songCols()[songCols().length - 1]);
    expect(last).not.toContain('start_cue');
    expect(last).not.toContain('arrangement');
    expect(last).toContain('lyrics');
    expect(last).toContain('first_downbeat_ms');
  });
});
