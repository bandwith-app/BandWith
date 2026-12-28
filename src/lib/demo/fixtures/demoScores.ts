/**
 * Digital scores in the demo (320): the functions and the private bucket, as
 * the server answers them, and a fixture to see them with. Demo only.
 *
 * `?demo-fixture=scores` turns `digital_scores` on for the demo band and puts
 * "Night Ferry" first in tonight's setlist: six parts, no chords, no words
 * (e2e/assets/scores, written for BandWith). One part has no player.
 */
import { asSongChart } from '@/lib/ireal';
import { anchorOf, asAnchor } from '@/lib/score/move';
import type { DemoDB } from '../seed';

export const SCORES_FIXTURE = 'scores';
export const NIGHT_FERRY_ID = 'ce000000-0000-4000-8000-000000000011';
const ROW_ID = 'ce000000-0000-4000-8000-000000000012';
/** Tonight's gig setlist in the seed ("Rooftop set"). */
const TONIGHT = '10000190-0000-4000-8000-000000000400';
const FILE = '/e2e/assets/scores/night-ferry.musicxml';

type Row = Record<string, any>;
type Answer = { data: unknown; error: { code: string; message: string } | null };

/** The bucket: path → the file, for this page (the fixture's own is on the dev server). */
const files = new Map<string, Blob>();

export const demoScoreFiles = {
  keep: (path: string, body: unknown) => {
    if (typeof Blob !== 'undefined' && body instanceof Blob) files.set(path, body);
  },
  drop: (paths: string[]) => paths.forEach((p) => files.delete(p)),
  read: async (path: string): Promise<{ data: Blob | null; error: { message: string } | null }> => {
    const kept = files.get(path);
    if (kept) return { data: kept, error: null };
    if (!path.endsWith('/night-ferry.musicxml')) return { data: null, error: { message: 'Object not found' } };
    try {
      const res = await fetch(FILE);
      return res.ok ? { data: await res.blob(), error: null } : { data: null, error: { message: 'Object not found' } };
    } catch {
      return { data: null, error: { message: 'Failed to fetch' } };
    }
  },
};

/** bw_save_score, bw_assign_score_parts, bw_remove_score. Null: another function. */
export function demoScoreRpc(fn: string, args: Row, table: (name: string) => Row[], uid: string): Answer | null {
  if (!/^bw_(save_score|assign_score_parts|remove_score)$/.test(fn)) return null;
  const no = (message: string, code = '42501'): Answer => ({ data: null, error: { code, message } });
  const song = table('songs').find((s) => s.id === args.p_song_id);
  if (!song || !table('band_members').some((m) => m.band_id === song.band_id && m.user_id === uid && m.role === 'admin')) return no('Not allowed');
  const scores = table('song_scores');
  const had = scores.find((s) => s.song_id === song.id);
  const setPlayers = (players: Record<string, string[]>) => {
    const rows = table('song_score_players');
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i].song_id === song.id) rows.splice(i, 1);
    for (const [part, users] of Object.entries(players)) for (const user_id of users) rows.push({ song_id: song.id, user_id, part_id: part });
  };
  if (fn === 'bw_assign_score_parts') {
    if (!had) return no('No score', 'P0002');
    setPlayers(args.p_players ?? {});
    return { data: null, error: null };
  }
  // 346: a new file's anchor is what the app sent with it, else the song as it is.
  const anchor = had?.path === args.p_path ? had?.anchor : (asAnchor((args.p_form as Row | null)?.anchor) ?? anchorOf({ key: song.key as string | null, chart: asSongChart(song.chord_chart), lyrics: song.lyrics as string | null }));
  if (had) scores.splice(scores.indexOf(had), 1);
  if (fn === 'bw_remove_score') {
    setPlayers({});
    return { data: { unused: had ? [had.path] : [] }, error: null };
  }
  scores.push({
    song_id: song.id, band_id: song.band_id, path: args.p_path, file_name: args.p_file_name ?? null, parts: args.p_parts, form: args.p_form ?? null, anchor,
    source: args.p_source ?? 'file', updated_by: uid, updated_at: new Date().toISOString(),
  });
  if (args.p_players) setPlayers(args.p_players);
  return { data: { unused: had ? [had.path] : [] }, error: null };
}

const part = (id: string, name: string, index: number, more: Row = {}) => ({ id, name, index, bars: 16, transpose: 0, staves: 1, plays: true, ...more });
const eight = () => Array.from({ length: 8 }, () => ({ chords: [] as string[] }));
/** musicXmlForm of the file (checked in demoScores.test.ts). */
export const NIGHT_FERRY_FORM = {
  chart: {
    v: 1, source: 'musicxml', title: 'Night Ferry', composer: 'BandWith', key: 'F', bpm: 92, time: '4/4',
    sections: [{ label: 'A', bars: eight() }, { label: 'B', bars: eight().map((b, i) => (i === 7 ? { ...b, final: true } : b)) }],
  },
  measures: Array.from({ length: 16 }, (_, i) => i),
};

/** Adds the song with its score (once) and turns the flag on. Returns whether anything changed. */
export function addDemoScores(db: DemoDB, now = new Date().toISOString()): boolean {
  const setlist = db.setlists?.find((s) => s.id === TONIGHT);
  if (!setlist || !db.songs || !db.setlist_songs) return false;
  if (db.songs.some((s) => s.id === NIGHT_FERRY_ID)) return false;
  const band = setlist.band_id;
  const member = (name: string) => db.profiles.find((p) => p.instrument === name)?.id as string | undefined;
  (db.band_features ??= []).push({ band_id: band, key: 'digital_scores', enabled: true });
  db.songs.push({
    id: NIGHT_FERRY_ID, band_id: band, title: 'Night Ferry', artist: 'BandWith', duration_seconds: 42, bpm: 92, key: 'F', genre: 'Soul / Funk', category: 'repertoire',
    status: 'ready', priority: 'normal', times_played: 0, added_by: setlist.created_by, lyrics: null, notes: null, chord_chart: null, time_signature: '4/4',
    count_in_bars: 1, pickup_beats: 0, backing_track: false, line_timing: null, created_at: now, updated_at: now,
  });
  db.setlist_songs.push({ id: ROW_ID, setlist_id: TONIGHT, song_id: NIGHT_FERRY_ID, position: 0, set_number: 1, notes: null, created_at: now });
  setlist.song_count = (Number(setlist.song_count) || 0) + 1;
  (db.song_scores ??= []).push({
    song_id: NIGHT_FERRY_ID, band_id: band, path: `${band}/${NIGHT_FERRY_ID}/night-ferry.musicxml`, file_name: 'night-ferry.musicxml', source: 'file',
    parts: [
      part('P1', 'Voice', 0), part('P2', 'Trumpet in Bb', 1, { transpose: -2 }), part('P3', 'Electric Guitar', 2),
      part('P4', 'Piano', 3, { staves: 2 }), part('P5', 'Bass Guitar', 4), part('P6', 'Drumset', 5),
    ],
    form: NIGHT_FERRY_FORM, anchor: { key: 'F', chart: [], lyrics: [] }, updated_by: setlist.created_by, updated_at: now,
  });
  const players: [string, string][] = [['P1', 'Vocals'], ['P3', 'Guitar'], ['P4', 'Keys'], ['P5', 'Bass'], ['P6', 'Drums']];
  (db.song_score_players ??= []).push(...players.flatMap(([p, who]) => (member(who) ? [{ song_id: NIGHT_FERRY_ID, user_id: member(who), part_id: p }] : [])));
  return true;
}
