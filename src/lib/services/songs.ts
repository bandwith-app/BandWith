import { readAllPages } from './allPages';
import { groupSets } from '@/lib/setMarks';
import { removeScoreFiles, scoreFilesOf } from './songScores';
import { pageFilesOf, removePageFiles } from './songPages';
import { supabase, getSafeUser } from '../supabase';
import { removeSongFiles } from './songFiles';
import type { SongChart } from '../ireal';
import { voicesKey } from '@/lib/voicesKey';
import { withMyKeys } from '@/lib/songPage/setKeyOutbox';
import { withoutGone } from '@/lib/heldDeletes';
import { overMine, type SeenRow, inStoredOrder, sameRows } from '@/lib/setlistOver';
import { isCancelledStatus } from '@/lib/eventStatus';
import { byNextNight, NIGHT_COLUMNS, toCome, type NightRow } from '@/lib/nextNight';

/**
 * RLS refused the write (0 rows): an error the UI maps to a translated
 * "only admins" message (src/lib/userError.ts); the text is for logs only.
 */
const permissionError = (message: string) => Object.assign(new Error(message), { code: '42501' });

// Types
/** 'suggested': proposed by a member; an admin moves it to learning / ready. */
export type SongStatus = 'suggested' | 'learning' | 'ready' | 'archived';
export type SongPriority = 'high' | 'medium' | 'low';
/** Where a song came from (songs.source, 199): typed in, a file, the built-in list. */
export type SongSource = 'manual' | 'import' | 'catalog';

export interface Song {
  id: string;
  band_id: string;
  
  title: string;
  artist?: string;
  duration_seconds?: number;
  bpm?: number;
  key?: string;
  genre?: string;
  category?: string;
  
  status: SongStatus;
  priority: SongPriority;
  
  audio_url?: string;
  /** Its second file: the recording beside its backing track, or the other way round (335, songAudio.ts). */
  other_audio_url?: string | null;
  chart_url?: string;
  lyrics?: string;
  /** Chords and form imported from iReal Pro (no melody, no lyrics). */
  chord_chart?: SongChart | null;
  /** Live mode (171): "4/4", "6/8"…; null = the chart's, else 4/4. */
  time_signature?: string | null;
  /** Bars of count-in (1, or 2 for slow songs; 171). */
  count_in_bars?: number;
  /** The song starts this many beats before bar 1 (171). */
  pickup_beats?: number;
  /** Played with a backing track: no count-in offered (171). */
  backing_track?: boolean;
  /** Where each lyric line starts (src/lib/lineTiming.ts; 171). */
  line_timing?: unknown;
  /** Who sings what, usually (voiceParts.ts; 172). */
  vocal_parts?: unknown;
  notes?: string;
  
  spotify_id?: string;
  apple_music_id?: string;
  youtube_url?: string;
  
  times_played?: number;
  last_played_at?: string;

  /** 333: the band's signs, styles, colors and shapes (songPage/bandMarks.ts). */
  band_marks?: unknown;
  /** 360: the song on bars (src/lib/track/plan.ts). */
  track_plan?: unknown;
  /** 199; null on songs saved before it (or by an older build). */
  source?: SongSource | null;
  
  added_by?: string;
  created_at: string;
  updated_at: string;
}

/** A song update where null clears a column. */
export type SongChanges = { [K in keyof Song]?: Song[K] | null };

export interface Setlist {
  id: string;
  band_id: string;
  
  name: string;
  description?: string;
  is_template: boolean;
  
  total_duration_seconds?: number;
  song_count?: number;
  
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface SetlistSong {
  id: string;
  setlist_id: string;
  song_id: string;
  
  position: number;
  set_number: number;
  notes?: string;
  /** The key it is played in in this setlist only (330); null: the song's own. Absent before 330. */
  key?: string | null;
  /** The name of the set the row is in, and whether it is one of the Spares (366); absent before 366. */
  set_name?: string | null;
  spare?: boolean | null;
  
  created_at: string;
  
  // Joined data
  song?: Song;
}

export interface SetlistWithSongs extends Setlist {
  songs: SetlistSong[];
}

// ============================================
// SONGS CRUD
// ============================================

/**
 * Every song column except lyrics, chord_chart and notes, which are about 80%
 * of a song row. Pickers and lists that only show titles use these
 * (Supabase egress, docs/plans/scaling-and-costs.md); the repertoire, the
 * reader and the editor still load full songs.
 */
export const SONG_LIST_COLUMNS =
  'id, band_id, title, artist, duration_seconds, bpm, key, genre, category, status, priority, ' +
  'audio_url, chart_url, spotify_id, apple_music_id, youtube_url, times_played, last_played_at, ' +
  'added_by, created_at, updated_at';

/**
 * A full song: every column but songs.tempo_map (203: up to 32 KB a row,
 * read only by the live pack and the tempo map review screen). Named, not
 * `*`, so the repertoire, the setlist editors and the song form never pull
 * it (Supabase egress). A new songs column the app reads goes here too.
 */
const SONG_CORE_COLUMNS =
  `${SONG_LIST_COLUMNS}, lyrics, notes, chord_chart, time_signature, count_in_bars, pickup_beats, backing_track, line_timing, vocal_parts`;
/** Columns of migrations that may not be on a database yet (199, 201, 202, 215, 333, 335): dropped while missing. */
const SONG_NEWER_COLUMNS = ['source', 'first_downbeat_ms', 'start_cue', 'arrangement', 'track_arrangement', 'band_marks', 'other_audio_url', 'track_plan'];
const missingNewer = new Set<string>();

/** The full columns this database has, as far as we know. */
export const songFullColumns = () => [SONG_CORE_COLUMNS, ...SONG_NEWER_COLUMNS.filter((c) => !missingNewer.has(c))].join(', ');

/** "column songs.start_cue does not exist" → start_cue (only one of the newer columns). */
const missingNewerColumn = (error: unknown): string | undefined => {
  const named = /column\s+(?:"?\w+"?\.)?"?(\w+)"?\s+does not exist/i.exec(String((error as { message?: unknown })?.message ?? ''))?.[1];
  return named && SONG_NEWER_COLUMNS.includes(named) && !missingNewer.has(named) ? named : undefined;
};

/** Runs a query with the full song columns; a newer column the database lacks is dropped and it runs again. */
async function withFullColumns<T extends { error: unknown }>(run: (cols: string) => PromiseLike<T>): Promise<T> {
  for (;;) {
    const res = await run(songFullColumns());
    const gone = res.error ? missingNewerColumn(res.error) : undefined;
    if (!gone) return res;
    missingNewer.add(gone);
  }
}

/** This database keeps a song's backing track beside its recording (335). */
export const hasTwoFiles = () => !missingNewer.has('other_audio_url');

/** Tests: ask for the newer columns again. */
export const resetSongColumnsProbe = () => missingNewer.clear();

export const getSongs = async (
  bandId: string,
  options?: {
    status?: SongStatus | SongStatus[];
    priority?: SongPriority;
    category?: string;
    search?: string;
    limit?: number;
    /** 'list': no lyrics, chord chart or notes (they come back undefined). */
    columns?: 'list' | 'full';
    /** Archived songs too (by default they are left out, like asking for no status). */
    includeArchived?: boolean;
  }
): Promise<{ data: Song[] | null; error: Error | null }> => {
  try {
    const build = (cols: string) => {
      let query = supabase
        .from('songs')
        .select(cols)
        .eq('band_id', bandId)
        .order('title', { ascending: true })
        .order('id', { ascending: true });

      if (options?.status) {
        if (Array.isArray(options.status)) {
          query = query.in('status', options.status);
        } else {
          query = query.eq('status', options.status);
        }
      }
      // Archived songs (the catalogue clean-up's rows, Q2) are out of every
      // list unless asked for. A row without a status stays: neq alone would
      // drop it too. With a search both go in ONE or() holding an and(), so
      // the server applies them together, before the limit (hub review E).
      const hideArchived = !options?.status && !options?.includeArchived;
      const searchOr = options?.search ? `or(title.ilike.%${options.search}%,artist.ilike.%${options.search}%)` : null;
      if (hideArchived) query = query.or(searchOr ? `and(or(${NOT_ARCHIVED}),${searchOr})` : NOT_ARCHIVED);
      else if (searchOr) query = query.or(searchOr.slice(3, -1));

      if (options?.priority) {
        query = query.eq('priority', options.priority);
      }

      if (options?.category) {
        query = query.eq('category', options.category);
      }

      if (options?.limit) {
        query = query.limit(options.limit);
      }
      return query;
    };

    // Every page (walk N3): past 1,000 songs the server says nothing about the rest.
    const read = (cols: string): PromiseLike<{ data: unknown; error: unknown }> =>
      options?.limit ? build(cols) : readAllPages<unknown>((from, to) => build(cols).range(from, to));
    const { data, error } = options?.columns === 'list' ? await read(SONG_LIST_COLUMNS) : await withFullColumns((cols) => read(cols));

    if (error) throw error;

    // A list-columns row has no lyrics/chord_chart/notes: those fields stay undefined.
    const rows = data as unknown as Song[] | null;
    return { data: rows && withoutGone('song', rows), error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** PostgREST filter: a song that is not archived (no status counts as not archived). */
export const NOT_ARCHIVED = 'status.is.null,status.neq.archived';

/** The band's songs' genres, for the genre suggestions (archived songs left out). */
export const getBandGenres = async (bandId: string): Promise<Array<{ genre?: string | null }>> => {
  const { data } = await supabase.from('songs').select('genre').eq('band_id', bandId).not('genre', 'is', null).or(NOT_ARCHIVED);
  return (data || []) as Array<{ genre?: string | null }>;
};

/**
 * How many songs the band's library holds (archived ones left out), or with
 * one status. null when it can't be read (offline, an error): unknown is not zero.
 */
export const readSongCount = async (bandId: string, status?: Exclude<SongStatus, 'archived'>): Promise<number | null> => {
  try {
    let query = supabase.from('songs').select('id', { count: 'exact', head: true }).eq('band_id', bandId);
    query = status ? query.eq('status', status) : query.or(NOT_ARCHIVED);
    const { count } = await query;
    return count ?? null;
  } catch {
    return null;
  }
};

/** The same count, 0 when it can't be read. */
export const countSongs = async (bandId: string, status?: Exclude<SongStatus, 'archived'>): Promise<number> =>
  (await readSongCount(bandId, status)) ?? 0;

/** Postgres 42703 / PostgREST PGRST204 about songs.source: 199 isn't applied yet. */
export const isMissingSourceColumn = (error: { code?: string; message?: string } | null | undefined): boolean =>
  !!error && (error.code === '42703' || error.code === 'PGRST204') && /source/i.test(error.message || '');

const withoutSource = <T extends Record<string, unknown>>(row: T): Omit<T, 'source'> => {
  const { source: _drop, ...rest } = row;
  return rest;
};

/**
 * Inserts song rows and returns them. Rows carry `source` (199); until 199
 * is on the database the insert is sent again without it, so saving a song
 * never fails on the new column. `again`: the rows have ids made on the
 * device and may be there already (a lost answer): those are left as they
 * are and not returned.
 */
export async function insertSongRows(rows: Record<string, unknown>[], again = false): Promise<{ data: Song[] | null; error: any }> {
  const write = (r: Record<string, unknown>[]) =>
    (again
      ? supabase.from('songs').upsert(r as any[], { onConflict: 'id', ignoreDuplicates: true })
      : supabase.from('songs').insert(r as any[])
    ).select();
  const first = await write(rows);
  if (first.error && isMissingSourceColumn(first.error) && rows.some((r) => 'source' in r)) {
    return write(rows.map(withoutSource)) as unknown as Promise<{ data: Song[] | null; error: any }>;
  }
  return first as { data: Song[] | null; error: any };
}

export const createSong = async (songData: Partial<Song>): Promise<{ data: Song | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    const row = { ...songData, added_by: user.id } as Record<string, unknown>;
    let { data, error } = await supabase.from('songs').insert(row as any).select().single();
    if (error && isMissingSourceColumn(error) && 'source' in row) {
      ({ data, error } = await supabase.from('songs').insert(withoutSource(row) as any).select().single());
    }

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** One song as stored now (the form reloads it after a save conflict). */
/** Song titles by id (best effort: missing ones are left out). */
export const getSongTitles = async (ids: string[]): Promise<Record<string, string>> => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  try {
    const { data, error } = await supabase.from('songs').select('id, title').in('id', unique);
    if (error || !Array.isArray(data)) return {};
    return Object.fromEntries((data as { id: string; title: string }[]).map((r) => [r.id, r.title]));
  } catch {
    return {};
  }
};

export const getSong = async (songId: string): Promise<{ data: Song | null; error: Error | null }> => {
  try {
    const { data, error } = await withFullColumns((cols) => supabase.from('songs').select(cols).eq('id', songId).single());
    if (error) throw error;
    return { data: data as unknown as Song, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const updateSong = async (
  songId: string,
  updates: SongChanges
): Promise<{ data: Song | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('songs')
      .update(updates)
      .eq('id', songId)
      .select()
      .single();

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

const fileColumns = () => ['audio_url', 'chart_url', 'band_id', ...(hasTwoFiles() ? ['other_audio_url'] : [])].join(', ');
const filesIn = (row: unknown): (string | null | undefined)[] => {
  const s = (row ?? {}) as Partial<Record<'audio_url' | 'other_audio_url' | 'chart_url', string | null>>;
  return [s.audio_url, s.other_audio_url, s.chart_url];
};

export const deleteSong = async (songId: string): Promise<{ error: Error | null }> => {
  try {
    const { data: existing } = await supabase
      .from('songs')
      .select(fileColumns())
      .eq('id', songId)
      .maybeSingle();
    const scores = await scoreFilesOf([{ id: songId }]);
    const pages = await pageFilesOf([songId]);

    // RLS lets only band admins delete songs; for anyone else the delete
    // "succeeds" with zero rows, so ask for the deleted ids back.
    const { data: deleted, error } = await supabase
      .from('songs')
      .delete()
      .eq('id', songId)
      .select('id');

    if (error) throw error;
    if (!deleted || deleted.length === 0) {
      throw permissionError('Only band admins can delete songs.');
    }
    // Files in storage go with the song (only once it is really gone).
    await removeSongFiles(filesIn(existing));
    await removeScoreFiles([...scores.values()]);
    await removePageFiles([...pages.values()].flat());

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

/**
 * Delete many songs at once (an import's Undo, "Delete songs" in the
 * Repertoire), a hundred per request, with their stored files. RLS lets only
 * band admins delete; `deleted` counts the rows really gone. Setlist entries
 * go with the songs (ON DELETE CASCADE).
 */
export const deleteSongs = async (ids: string[]): Promise<{ deleted: number; error: Error | null }> => {
  const unique = [...new Set(ids.filter(Boolean))];
  let deleted = 0;
  try {
    for (let i = 0; i < unique.length; i += 100) {
      const chunk = unique.slice(i, i + 100);
      const { data: files } = await supabase.from('songs').select(`id, ${fileColumns()}`).in('id', chunk);
      const scores = await scoreFilesOf((files ?? []) as unknown as { id: string }[]);
      const pages = await pageFilesOf(chunk);
      const { data: gone, error } = await supabase.from('songs').delete().in('id', chunk).select('id');
      if (error) throw error;
      const goneIds = new Set(((gone ?? []) as { id: string }[]).map((r) => r.id));
      deleted += goneIds.size;
      await removeSongFiles(((files ?? []) as unknown as { id: string }[]).filter((r) => goneIds.has(r.id)).flatMap(filesIn));
      await removeScoreFiles([...scores].filter(([id]) => goneIds.has(id)).map(([, path]) => path));
      await removePageFiles([...pages].filter(([id]) => goneIds.has(id)).flatMap(([, paths]) => paths));
    }
    if (unique.length > 0 && deleted === 0) throw permissionError('Only band admins can delete songs.');
    return { deleted, error: null };
  } catch (error: any) {
    return { deleted, error };
  }
};

/** Upcoming gigs that use any of these setlists (for delete confirmations). */
export const getUpcomingGigsForSetlists = async (
  setlistIds: string[],
): Promise<{ data: { title: string; date: string }[] | null; error: Error | null }> => {
  if (setlistIds.length === 0) return { data: [], error: null };
  try {
    const { data, error } = await supabase
      .from('events')
      .select(`title, status, ${NIGHT_COLUMNS}`)
      .in('setlist_id', setlistIds)
      .or(toCome())
      .order('event_date', { ascending: true })
      .limit(500);
    if (error) throw error;
    const live = ((data || []) as (NightRow & { title?: string | null; status?: string | null })[]).filter((e) => !isCancelledStatus(e.status));
    return { data: byNextNight(live).slice(0, 50).map((e) => ({ title: e.title || '', date: e.night })), error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** Where a song is used: setlist names and the upcoming gigs playing them. Null when it can't be looked up. */
export const getSongUsage = async (songId: string): Promise<{ setlists: string[]; gigs: { title: string; date: string }[] } | null> => {
  try {
    const { data, error } = await supabase.from('setlist_songs').select('setlist_id, setlist:setlists(name)').eq('song_id', songId);
    if (error) throw error;
    const rows = (data || []) as unknown as { setlist_id: string; setlist?: { name?: string | null } | null }[];
    const ids = [...new Set(rows.map((r) => r.setlist_id))];
    const names = [...new Set(rows.map((r) => r.setlist?.name || '').filter(Boolean))];
    const gigs = await getUpcomingGigsForSetlists(ids);
    if (gigs.error) throw gigs.error;
    return { setlists: names, gigs: gigs.data || [] };
  } catch {
    return null;
  }
};

/** Which of these songs are in the database; null when it can't be read. */
export const songsThere = async (ids: string[]): Promise<string[] | null> => {
  const there: string[] = [];
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase.from('songs').select('id').in('id', ids.slice(i, i + 100));
      if (error) throw error;
      there.push(...((data ?? []) as { id: string }[]).map((r) => r.id));
    }
    return there;
  } catch {
    return null;
  }
};

/**
 * Songs from a file (CSV/TXT list): marked as an import. With `again` (Try
 * again after a failure) the songs carry ids made on the device, and the ones
 * that went in the first time are not added twice (audit of #725, M3).
 */
export const bulkCreateSongs = async (
  bandId: string,
  songs: (Omit<Song, 'id' | 'band_id' | 'created_at' | 'updated_at'> & { id?: string })[],
  again = false,
): Promise<{ data: Song[] | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await insertSongRows(
      songs.map((s) => ({
        source: 'import' as SongSource,
        ...s,
        band_id: bandId,
        added_by: user.id,
      })),
      again,
    );

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

// ============================================
// SETLISTS CRUD
// ============================================

export const getSetlists = async (
  bandId: string,
  options?: {
    isTemplate?: boolean;
    limit?: number;
    /** Each setlist's songs in order too, without the song data (the copy kept for offline). */
    withRows?: boolean;
  }
): Promise<{ data: (Setlist & { rows?: SetlistSong[]; lengths?: Record<string, number> })[] | null; error: Error | null }> => {
  try {
    let query = supabase
      .from('setlists')
      .select('*')
      .eq('band_id', bandId)
      .order('created_at', { ascending: false });

    if (options?.isTemplate !== undefined) {
      query = query.eq('is_template', options.isTemplate);
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    const { data: found, error } = await query;

    if (error) throw error;
    const data = found && withoutGone('setlist', found as Setlist[]);

    // Live totals: the stored song_count / total_duration_seconds can be stale
    // (the duration was never written), so count from the setlist's songs.
    const ids = (data || []).map((s: Setlist) => s.id);
    if (ids.length > 0) {
      // Page by page: past 1,000 rows in all, no setlist was kept with its songs, so none opened offline (Dec 23).
      const asked = Date.now();
      const { data: read, error: rowsError } = await readAllPages<{ id: string }>((from, to) =>
        (supabase
          .from('setlist_songs')
          .select('*, song:songs (duration_seconds)')
          .in('setlist_id', ids)
          .order('id')
          .range(from, to)) as unknown as PromiseLike<{ data: { id: string }[] | null; error: unknown }>);
      if (!rowsError && read) {
        const rows = withMyKeys(read, asked);
        const totals = new Map<string, { count: number; seconds: number }>();
        const all = rows as unknown as Array<{ setlist_id: string; song_id: string; song?: { duration_seconds?: number | null } | null }>;
        // A song this account can't read (null) isn't on the setlist's page: it isn't counted either.
        const known = all.filter((r) => r.song !== null);
        const lengthsIn = (id: string) => Object.fromEntries(known.filter((r) => r.setlist_id === id).map((r) => [r.song_id, r.song?.duration_seconds || 0]));
        const inOrder = (id: string) =>
          (all as unknown as SetlistSong[])
            .filter((r) => r.setlist_id === id)
            .map(({ song: _song, ...r }) => r)
            .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position);
        // The Spares are in neither total (366).
        const spares = new Set(
          ids.flatMap((id) =>
            groupSets(known.filter((r) => r.setlist_id === id) as unknown as SetlistSong[], (r) => ({ n: r.set_number, spare: r.spare }))
              .flatMap((g) => (g.spare ? g.items : [])),
          ) as unknown as typeof known,
        );
        for (const r of known) {
          if (spares.has(r)) continue;
          const t = totals.get(r.setlist_id) || { count: 0, seconds: 0 };
          t.count += 1;
          t.seconds += r.song?.duration_seconds || 0;
          totals.set(r.setlist_id, t);
        }
        return {
          data: (data || []).map((s: Setlist) => {
            const t = totals.get(s.id);
            return { ...s, song_count: t?.count ?? 0, total_duration_seconds: t?.seconds ?? 0, ...(options?.withRows ? { rows: inOrder(s.id), lengths: lengthsIn(s.id) } : {}) };
          }),
          error: null,
        };
      }
    }

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * The song ids of several setlists, in running order, from one query that
 * downloads no song data (getSetlist loads every full song of one setlist).
 */
export const getSetlistSongIds = async (
  setlistIds: string[]
): Promise<{ data: Map<string, string[]>; /** By setlist, then song: the key it has there, when it has its own (330). */ keys?: Map<string, Record<string, string>>; error: Error | null }> => {
  const ids = new Map<string, string[]>();
  const keys = new Map<string, Record<string, string>>();
  if (setlistIds.length === 0) return { data: ids, keys, error: null };
  const read = (columns: string) =>
    supabase
      .from('setlist_songs')
      .select(columns)
      .in('setlist_id', setlistIds)
      .order('set_number', { ascending: true })
      .order('position', { ascending: true });
  let { data, error } = await read('setlist_id, song_id, key');
  // Before 330: no key to read.
  if (error && (error.code === '42703' || error.code === 'PGRST204')) ({ data, error } = await read('setlist_id, song_id'));
  if (error) return { data: ids, keys, error };
  for (const row of (data ?? []) as unknown as { setlist_id: string; song_id: string; key?: string | null }[]) {
    const list = ids.get(row.setlist_id) ?? [];
    list.push(row.song_id);
    ids.set(row.setlist_id, list);
    // Twice in a setlist: the first one's, as the rehearsal takes the song once.
    if (row.key && list.indexOf(row.song_id) === list.length - 1) keys.set(row.setlist_id, { ...keys.get(row.setlist_id), [row.song_id]: row.key });
  }
  return { data: ids, keys, error: null };
};

export const getSetlist = async (setlistId: string): Promise<{ data: SetlistWithSongs | null; error: Error | null }> => {
  try {
    const { data: setlist, error: setlistError } = await supabase
      .from('setlists')
      .select('*')
      .eq('id', setlistId)
      .single();

    if (setlistError) throw setlistError;

    // Get setlist songs with song data
    const asked = Date.now();
    // The songs' full columns, not songs(*): no tempo map (egress).
    const { data: songs, error: songsError } = await withFullColumns((cols) =>
      supabase
        .from('setlist_songs')
        .select(`*, song:songs (${cols})`)
        .eq('setlist_id', setlistId)
        .order('set_number', { ascending: true })
        .order('position', { ascending: true }),
    );

    if (songsError) throw songsError;

    return {
      data: {
        ...setlist,
        // A key changed here and not there yet (330): as it will be.
        songs: withMyKeys((songs || []) as unknown as { id: string }[], asked),
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const createSetlist = async (
  setlistData: Partial<Setlist>,
  /** `key`: sent only on a row that has one (330: a database without the column refuses it). */
  songs?: { song_id: string; position: number; set_number?: number; notes?: string; key?: string | null; set_name?: string | null; spare?: boolean | null }[]
): Promise<{ data: Setlist | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    const { data: setlist, error: insertError } = await supabase
      .from('setlists')
      .insert({
        ...setlistData,
        created_by: user.id,
        song_count: songs?.length || 0,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    // Add songs if provided
    if (songs && songs.length > 0) {
      const { error: songsError } = await supabase
        .from('setlist_songs')
        .insert(
          songs.map(({ key, set_name, spare, ...s }) => ({
            ...s,
            ...(key ? { key } : {}),
            ...(set_name ? { set_name } : {}),
            ...(spare ? { spare } : {}),
            setlist_id: setlist.id,
          }))
        );

      if (songsError) {
        // Don't leave an empty setlist behind that looks like it saved.
        await supabase.from('setlists').delete().eq('id', setlist.id);
        throw songsError;
      }
    }

    return { data: setlist, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/** A row of setlist_songs that is its own: the copy gets a new one of each. */
const OWN_ROW = ['id', 'setlist_id', 'created_at', 'updated_at', 'song'];

/**
 * A copy of a saved setlist under `name` (walk D10): the same songs in the
 * same order and sets, with each one's notes, key, singers, cue and
 * arrangement. The original is only read.
 */
export const duplicateSetlist = async (setlistId: string, name: string): Promise<{ data: Setlist | null; error: Error | null }> => {
  const read = await getSetlist(setlistId);
  if (read.error || !read.data) return { data: null, error: read.error ?? new Error('not found') };
  const { id: _id, created_at: _c, updated_at: _u, created_by: _by, song_count: _n, songs, ...setlist } = read.data;
  const rows = songs.map((row, i) => ({
    ...Object.fromEntries(Object.entries(row).filter(([k, v]) => !OWN_ROW.includes(k) && v != null)),
    song_id: row.song_id,
    position: row.position ?? i,
  }));
  return createSetlist({ ...setlist, name }, rows);
};

export const updateSetlist = async (
  setlistId: string,
  updates: Partial<Setlist>
): Promise<{ data: Setlist | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('setlists')
      .update(updates)
      .eq('id', setlistId)
      .select()
      .single();

    if (error) throw error;

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const deleteSetlist = async (setlistId: string): Promise<{ error: Error | null }> => {
  try {
    const { data: deleted, error } = await supabase
      .from('setlists')
      .delete()
      .eq('id', setlistId)
      .select('id');

    if (error) throw error;
    if (!deleted || deleted.length === 0) {
      throw permissionError('This setlist could not be deleted. You may not have permission.');
    }

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// SETLIST SONGS
// ============================================

/** Recount a setlist's songs and store it on the setlist (there is no RPC for this). */
const refreshSetlistSongCount = async (setlistId: string): Promise<void> => {
  const { count, error } = await supabase
    .from('setlist_songs')
    .select('id', { count: 'exact', head: true })
    .eq('setlist_id', setlistId);
  if (error || count == null) return;
  await supabase.from('setlists').update({ song_count: count }).eq('id', setlistId);
};

export const addSongToSetlist = async (
  setlistId: string,
  songId: string,
  position: number,
  setNumber: number = 1
): Promise<{ data: SetlistSong | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('setlist_songs')
      .insert({
        setlist_id: setlistId,
        song_id: songId,
        position,
        set_number: setNumber,
      })
      .select()
      .single();

    if (error) throw error;

    await refreshSetlistSongCount(setlistId);

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const removeSongFromSetlist = async (setlistSongId: string): Promise<{ error: Error | null }> => {
  try {
    // Get setlist_id before deleting
    const { data: setlistSong } = await supabase
      .from('setlist_songs')
      .select('setlist_id')
      .eq('id', setlistSongId)
      .maybeSingle();

    const { error } = await supabase
      .from('setlist_songs')
      .delete()
      .eq('id', setlistSongId);

    if (error) throw error;

    if (setlistSong?.setlist_id) {
      await refreshSetlistSongCount(setlistSong.setlist_id);
    }

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

/** One entry for replaceSetlistSongs: a song id, or a song id with its set. */
export type SetlistSongInput =
  | string
  /** `id`: the row this entry is (Stage's order): it keeps that row, never matched by song. */
  /** `key`: the key it is played in here (330), null for the song's own: written on its row, whatever that has. Left out: the row's stays. */
  /** `set_name`, `spare` (366): sent on every entry or on none; on none, the database keeps each set's. */
  | { song_id: string; set_number?: number; notes?: string | null; id?: string; key?: string | null; set_name?: string | null; spare?: boolean | null };

type PreviousSetlistRow = { song_id: string; set_number: number | null; position: number };

/**
 * A setlist as an editor loaded it: its name and its songs in play order.
 * A save that carries it is written only while the setlist is still that
 * (188); otherwise it returns what is stored now as `conflict`. A song with
 * `id` checks that row is still in that place (the same song twice swapped
 * is a change); with `vocal_parts`, that who sings it is unchanged.
 */
export type SetlistStateSong = { song_id: string; set_number: number; id?: string; vocal_parts?: unknown; set_name?: string | null; spare?: boolean | null };
export type SetlistState = { name: string; songs: SetlistStateSong[] };

/** A setlist's rows as a save left them, in play order (188 `rows`). */
export type SavedSetlistRow = { id: string; song_id: string; set_number: number; position: number; /** The key it is played in here (330): only when this save wrote some. */ key?: string | null; /** As sent (366). */ set_name?: string | null; spare?: boolean };

/**
 * Stored rows → their running order, as SetlistState has it: each with its
 * row id, and who sings it when `withVoices` (rows read with vocal_parts).
 */
export const setlistOrder = (
  rows: { id?: string; song_id: string; position: number; set_number?: number | null; vocal_parts?: unknown; key?: string | null; set_name?: string | null; spare?: boolean | null }[],
  opts?: { withVoices?: boolean; /** With the key each is played in here (330). */ withKeys?: boolean }
): (SetlistStateSong & { key?: string | null })[] =>
  [...rows]
    .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position || String(a.id ?? '').localeCompare(String(b.id ?? '')))
    .map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      song_id: r.song_id,
      set_number: r.set_number ?? 1,
      ...(opts?.withVoices ? { vocal_parts: r.vocal_parts ?? null } : {}),
      ...(opts?.withKeys ? { key: r.key ?? null } : {}),
      ...(r.set_name ? { set_name: r.set_name } : {}),
      ...(r.spare ? { spare: true } : {}),
    }));

export type SetlistExpected = SetlistState | Pick<SetlistState, 'songs'>;

/** `stored` is still what `expected` was, checked like 188 (ids and singers when expected has them). */
export const setlistMatches = (stored: SetlistState, expected: SetlistState) =>
  stored.name === expected.name &&
  stored.songs.length === expected.songs.length &&
  inStoredOrder(expected.songs).every((x, i) => {
    const s = inStoredOrder(stored.songs)[i];
    return (
      x.song_id === s.song_id &&
      (x.set_number ?? 1) === (s.set_number ?? 1) &&
      (!x.id || x.id === s.id) &&
      (!('vocal_parts' in x) || voicesKey(x.vocal_parts) === voicesKey(s.vocal_parts)) &&
      (!('set_name' in x) || (x.set_name ?? null) === (s.set_name ?? null)) &&
      (!('spare' in x) || !!x.spare === !!s.spare)
    );
  });

/** The function from 188 isn't on the server yet (older database). */
const isMissingFunction = (e: unknown) => {
  const err = e as { code?: string; message?: string } | null;
  return !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message || ''));
};

const setlistEntry = (entry: SetlistSongInput) => {
  const item = typeof entry === 'string' ? { song_id: entry } : entry;
  const setNumber =
    typeof item.set_number === 'number' && Number.isFinite(item.set_number) && item.set_number >= 1
      ? Math.floor(item.set_number)
      : 1;
  return {
    ...('id' in item && item.id ? { id: item.id } : {}),
    song_id: item.song_id,
    set_number: setNumber,
    ...('notes' in item && item.notes !== undefined ? { notes: item.notes } : {}),
    // Not sent, the row keeps the one it has (340).
    ...('key' in item && item.key !== undefined ? { key: item.key || null } : {}),
    ...('spare' in item && item.spare !== undefined ? { set_name: item.set_name ?? null, spare: !!item.spare } : {}),
  };
};

/**
 * Replace a setlist's songs with `songs`, in order, and rename it when
 * `opts.name` is given.
 *
 * One request, one transaction on the server (bw_save_setlist_songs, 188):
 * if anything fails, or the app closes half-way, the setlist stays exactly
 * as it was (audit 09 #3: the old delete + insert could leave it empty).
 * Accepts plain song ids (old callers, everything goes in set 1) or objects
 * carrying `set_number`, so multi-set setlists keep their sets. Notes and
 * who-sings-what already stored for a song are kept unless the caller passes
 * new notes. `previous` is the order before the save (setlistChanges.ts).
 */
export const replaceSetlistSongs = async (
  setlistId: string,
  songs: SetlistSongInput[],
  /** expected without a name: only the songs are checked (a Stage order). */
  opts?: { name?: string; expected?: SetlistExpected }
): Promise<{ error: Error | null; previous?: PreviousSetlistRow[]; conflict?: SetlistState; rows?: SavedSetlistRow[] }> => {
  const entries = songs.map(setlistEntry);
  const name = opts?.name?.trim() || null;
  const expected = opts?.expected && { ...opts.expected, songs: inStoredOrder(opts.expected.songs) };
  try {
    const res = await supabase.rpc('bw_save_setlist_songs', {
      p_setlist_id: setlistId,
      p_songs: entries,
      p_name: name,
      ...(expected ? { p_expected: expected } : {}),
    });
    if (!res?.error) {
      const out = (res?.data ?? {}) as { previous?: PreviousSetlistRow[]; conflict?: boolean; current?: SetlistState; rows?: SavedSetlistRow[] };
      if (out.conflict && out.current) return { error: null, conflict: out.current };
      // It answers with ids and places: the names and Spares sent go back on them (366), for the list kept here.
      out.rows = out.rows?.map((r) => {
        const e = entries[r.position - 1];
        return e && 'spare' in e ? { ...r, set_name: e.set_name, spare: e.spare } : r;
      });
      // The keys went with the songs (340).
      if (out.rows?.some((r) => 'key' in r)) return { error: null, previous: Array.isArray(out.previous) ? out.previous : [], rows: out.rows };
      // A database without 340: after them.
      const keys = await putSetlistKeys(setlistId, songs);
      // Not saved whole: sent again, it finds its songs there and writes the keys.
      if (keys.error) return { error: keys.error };
      return {
        error: null,
        previous: Array.isArray(out.previous) ? out.previous : [],
        ...(Array.isArray(out.rows) ? { rows: out.rows.map((r) => (keys.of.has(r.id) ? { ...r, key: keys.of.get(r.id)! } : r)) } : {}),
      };
    }
    if (!isMissingFunction(res.error)) return { error: res.error as unknown as Error };
  } catch (error: any) {
    if (!isMissingFunction(error)) return { error };
  }
  // Database without 188 yet: the step-by-step save older builds use. The
  // name goes last, with the count, so a failed save never leaves it renamed.
  const res = await replaceSetlistSongsStepwise(setlistId, entries, name, expected);
  if (res.error || res.conflict) return res;
  const keys = await putSetlistKeys(setlistId, songs);
  return keys.error ? { error: keys.error } : res;
};

/** A database without the column yet (330): every song is in its own key there. */
const noKeyColumn = (e: unknown) => ['42703', 'PGRST204'].includes(String((e as { code?: unknown } | null)?.code ?? ''));

/**
 * The keys of a setlist just saved (330), on the row each song has now, where the save can't be known to have written
 * them (a database without 340, whose 188 gives a song its old row with the key it had there; an answer that never came).
 * The n-th time a song is in the list is its n-th row. `of`: row id → key.
 */
export async function putSetlistKeys(setlistId: string, songs: SetlistSongInput[]): Promise<{ error: Error | null; of: Map<string, string | null> }> {
  const of = new Map<string, string | null>();
  const entries = songs.map((s) => (typeof s === 'string' ? { song_id: s } : s) as Exclude<SetlistSongInput, string>);
  if (!entries.some((s) => s.key !== undefined)) return { error: null, of };
  try {
    const { data, error } = await supabase.from('setlist_songs').select('id, song_id, set_number, position, key').eq('setlist_id', setlistId);
    if (error) throw error;
    const left = [...((data ?? []) as { id: string; song_id: string; set_number: number | null; position: number; key: string | null }[])].sort(
      (a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position,
    );
    const writes: PromiseLike<{ error: unknown }>[] = [];
    for (const s of [...entries].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1))) {
      const at = left.findIndex((r) => r.song_id === s.song_id);
      const row = at < 0 ? undefined : left.splice(at, 1)[0];
      if (!row || s.key === undefined) continue;
      const key = s.key || null;
      of.set(row.id, key);
      if ((row.key ?? null) !== key) writes.push(supabase.from('setlist_songs').update({ key }).eq('id', row.id));
    }
    const failed = (await Promise.all(writes)).find((r) => r.error)?.error;
    if (failed) throw failed;
    return { error: null, of };
  } catch (error) {
    return noKeyColumn(error) ? { error: null, of: new Map() } : { error: error as Error, of };
  }
}

/**
 * Before 188: read, delete, insert (put the old rows back if that fails),
 * recount. Like 188, the n-th time a song appears takes the n-th stored row
 * of that song: its id, notes and vocal_parts (who sings what for this gig,
 * 172) stay. When only the name changed, no row is rewritten at all.
 */
const replaceSetlistSongsStepwise = async (
  setlistId: string,
  entries: ReturnType<typeof setlistEntry>[],
  name: string | null = null,
  expected?: SetlistExpected
): Promise<{ error: Error | null; previous?: PreviousSetlistRow[]; conflict?: SetlistState; rows?: SavedSetlistRow[] }> => {
  try {
    // Read the current rows first so a failed insert can be undone. Every
    // column, so a database with 172 hands back vocal_parts and one without
    // it doesn't fail.
    const { data: previous, error: readError } = await supabase
      .from('setlist_songs')
      .select('*')
      .eq('setlist_id', setlistId);

    if (readError) throw readError;
    type StoredRow = {
      id: string;
      setlist_id: string;
      song_id: string;
      position: number;
      set_number: number | null;
      notes: string | null;
      vocal_parts?: unknown;
      key?: string | null;
      set_name?: string | null;
      spare?: boolean | null;
    };
    const previousRows = (previous || []) as StoredRow[];
    // In play order, like 188 and the editor.
    const ordered = [...previousRows].sort(
      (a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position || String(a.id).localeCompare(String(b.id))
    );
    // Changed since the editor loaded it: nothing is written.
    if (expected) {
      const { data: head, error: headError } = await supabase.from('setlists').select('name').eq('id', setlistId).single();
      if (headError) throw headError;
      const current: SetlistState = { name: (head as { name?: string } | null)?.name ?? '', songs: setlistOrder(previousRows, { withVoices: true }) };
      if (!setlistMatches(current, { name: current.name, ...expected })) return { error: null, conflict: current };
    }
    const hasVoices = previousRows.some((r) => 'vocal_parts' in r);
    const hasKeys = previousRows.some((r) => 'key' in r);
    const hasMarkColumns = previousRows.some((r) => 'spare' in r);
    // An entry naming its row keeps it (like 188); the rest match by song.
    const named = new Map<number, StoredRow>();
    entries.forEach((item, i) => {
      const r = 'id' in item && item.id ? ordered.find((o) => o.id === item.id && o.song_id === item.song_id) : undefined;
      if (r && ![...named.values()].includes(r)) named.set(i, r);
    });
    const claimed = new Set([...named.values()].map((r) => r.id));
    const bySong = new Map<string, StoredRow[]>();
    for (const r of ordered) if (!claimed.has(r.id)) bySong.set(r.song_id, [...(bySong.get(r.song_id) ?? []), r]);

    const rows = entries.map((item, i) => {
      const kept = named.get(i) ?? bySong.get(item.song_id)?.shift();
      return {
        ...(kept ? { id: kept.id } : {}),
        setlist_id: setlistId,
        song_id: item.song_id,
        position: i + 1,
        set_number: item.set_number,
        notes: 'notes' in item ? (item.notes ?? null) : kept?.notes ?? null,
        ...(hasVoices ? { vocal_parts: kept?.vocal_parts ?? null } : {}),
        ...(hasKeys ? { key: kept?.key ?? null } : {}),
        ...(hasMarkColumns ? { set_name: 'spare' in item ? item.set_name : kept?.set_name ?? null, spare: 'spare' in item ? item.spare : kept?.spare ?? null } : {}),
      };
    });

    // Same songs, sets, notes and positions (a rename): nothing to rewrite.
    const unchanged =
      rows.length === ordered.length &&
      rows.every((r, i) => {
        const o = ordered[i];
        return r.id === o.id && r.position === o.position && r.set_number === (o.set_number ?? 1) && r.notes === (o.notes ?? null) &&
          (!hasMarkColumns || ((r.set_name ?? null) === (o.set_name ?? null) && !!r.spare === !!o.spare));
      });

    let inserted: { id?: string }[] | null = null;
    if (!unchanged) {
      const { error: deleteError } = await supabase
        .from('setlist_songs')
        .delete()
        .eq('setlist_id', setlistId);

      if (deleteError) throw deleteError;

      if (rows.length > 0) {
        // New rows (no id) take the column defaults, not null.
        const { data: added, error: insertError } = await supabase
          .from('setlist_songs')
          .insert(rows, { defaultToNull: false })
          .select('id');
        inserted = Array.isArray(added) ? (added as { id?: string }[]) : null;

        if (insertError) {
          if (previousRows.length > 0) {
            const { error: restoreError } = await supabase
              .from('setlist_songs')
              .insert(previousRows);
            if (restoreError) {
              console.error('Could not restore setlist songs after a failed save:', restoreError);
            }
          }
          throw insertError;
        }
      }
    }

    const { error: updateError } = await supabase
      .from('setlists')
      .update({ song_count: rows.length, ...(name ? { name } : {}) })
      .eq('id', setlistId);

    if (updateError) throw updateError;

    // What was there before, in play order: callers sum up the change (setlistChanges.ts).
    const before = ordered
      .map(({ song_id, set_number, position }) => ({ song_id, set_number, position }));
    // The rows as saved, new ones with their new ids (inserted in this order).
    const saved = rows.map((r, i) => ({
      id: (r as { id?: string }).id ?? (inserted?.[i]?.id as string),
      song_id: r.song_id,
      set_number: r.set_number,
      position: r.position,
    }));
    return { error: null, previous: before, ...(saved.every((r) => !!r.id) ? { rows: saved } : {}) };
  } catch (error: any) {
    return { error };
  }
};

/**
 * Save a new song order for a setlist in one request (one transaction), so
 * band members' apps reload it once, already in the new order. `rows` come
 * from reorderRows (src/lib/stageLive.ts). Admins only (RLS, migration 074).
 */
export const saveSetlistOrder = async (
  rows: { id: string; setlist_id: string; song_id: string; position: number; set_number: number }[]
): Promise<{ error: Error | null; status?: number }> => {
  if (rows.length === 0) return { error: null };
  try {
    const { data, error, status } = await supabase
      .from('setlist_songs')
      .upsert(rows, { onConflict: 'id', defaultToNull: false })
      .select('id');
    // The HTTP status too: a 503 is worth trying again, a refusal is not (live outbox).
    if (error) return { error, status };
    if (!data || data.length !== rows.length) {
      throw permissionError('The new order could not be saved. You may not have permission.');
    }
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

/** A row of an order made in Live, as it is saved: with its set's name and Spares mark when it says them (366). */
export const orderEntry = (r: { id: string; song_id: string; set_number: number; set_name?: string | null; spare?: boolean }) => ({
  id: r.id,
  song_id: r.song_id,
  set_number: r.set_number,
  ...(r.spare !== undefined ? { set_name: r.set_name ?? null, spare: r.spare } : {}),
});

/**
 * Stage: the leader's new order (`rows`, from reorderRows), in one save (188)
 * and only over the order it was made on (`saved`, in play order). Another
 * admin removed or added a song meanwhile: nothing is written, no removed row
 * comes back (BW_SETLIST_CONFLICT). Each entry names its row, so the same
 * song twice keeps each row's notes and singers. Never a plain upsert.
 */
export const saveStageOrder = async (
  setlistId: string,
  rows: { id: string; song_id: string; set_number: number; set_name?: string | null; spare?: boolean }[],
  /** With `id`: that row must still be in that place (188 checks row ids). */
  saved: { songId: string; setNumber?: number; id?: string; setName?: string; spare?: boolean }[],
  /** Earlier orders of mine that may have landed: saved over them too. */
  mine?: SeenRow[][]
): Promise<{ error: Error | null }> => {
  // With a name or Spares in it (366), one given meanwhile is a change too.
  const marked = saved.some((s) => s.setName || s.spare);
  const res = await overMine(
    (expected: SetlistExpected) => replaceSetlistSongs(setlistId, rows.map(orderEntry), { expected }),
    { songs: saved.map((s) => ({ ...(s.id ? { id: s.id } : {}), song_id: s.songId, set_number: s.setNumber ?? 1, ...(marked ? { set_name: s.setName ?? null, spare: !!s.spare } : {}) })) },
    mine,
    rows
  );
  if (res.error) return { error: res.error };
  if (!res.conflict) return { error: null };
  // Changed meanwhile into exactly this order (sent before, its answer lost): saved.
  if (sameRows(rows, res.conflict.songs)) return { error: null };
  return { error: Object.assign(new Error('The setlist changed meanwhile.'), { code: 'BW_SETLIST_CONFLICT' }) };
};

/**
 * Save a song's lyrics only while they are still `expected` (what the editor
 * loaded), so one admin's chord edit never erases another's new verse
 * (audit 09 #6). One request, checked on the server (bw_save_song_lyrics,
 * 189). `conflict` holds the lyrics stored now when they had changed;
 * nothing was written then.
 */
export const saveSongLyricsIfUnchanged = async (
  songId: string,
  lyrics: string | null,
  expected: string | null,
  /** Other song-form columns saved in the same transaction (Transpose: key, chart). */
  fields?: SongChanges
): Promise<{ error: Error | null; conflict?: string | null }> => {
  // 189 takes only the song form's first columns (anything else: 22023, the
  // whole save refused). The rest (Live: count-in, time signature…) is
  // written once the lyrics are saved, never after a conflict.
  const own = fields ? Object.entries(fields).filter(([k]) => LYRICS_RPC_FIELDS.has(k)) : [];
  const later = fields ? Object.entries(fields).filter(([k]) => !LYRICS_RPC_FIELDS.has(k)) : [];
  const extra = own.length > 0 ? (Object.fromEntries(own) as SongChanges) : null;
  let res = await saveLyricsWith(songId, lyrics, expected, extra);
  // "Changed" into exactly these lyrics: a retry after a save that wrote the
  // lyrics, then lost the Live update (offline). It's this save, not a
  // bandmate's. The form's own fields go again over the stored lyrics.
  if (!res.error && res.conflict !== undefined && res.conflict === lyrics) {
    res = extra ? await saveLyricsWith(songId, lyrics, lyrics, extra) : { error: null };
  }
  if (res.error || res.conflict !== undefined || later.length === 0) return res;
  const { error } = await supabase.from('songs').update(Object.fromEntries(later)).eq('id', songId);
  return { error: (error as unknown as Error) ?? null };
};

/** JSON with its keys sorted at every level: jsonb gives keys back in its own order. */
const stableJson = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x,
  );

/**
 * Saves a song's changes only if its chord chart (and its lyrics, when
 * given) are still the ones the sheet opened with (chord analyzer, 12-15).
 * songs has no version column for the chart, so: read the chart, the lyrics
 * and updated_at; compare; then one update on that updated_at
 * (update_songs_updated_at bumps it on every save), so a save that lands in
 * between matches no row. stale: someone changed the song; reload it.
 */
export const saveSongIfChartUnchanged = async (
  songId: string,
  changes: SongChanges,
  base: { chart: unknown; lyrics?: string | null },
): Promise<{ error: Error | null; stale?: true }> => {
  const read = async () => {
    const { data, error } = await supabase.from('songs').select('chord_chart, lyrics, updated_at').eq('id', songId).single();
    const row = (data ?? null) as { chord_chart?: unknown; lyrics?: string | null; updated_at?: string | null } | null;
    return { error: error as unknown as Error | null, row };
  };
  const same = (row: { chord_chart?: unknown; lyrics?: string | null } | null) =>
    !!row && stableJson(row.chord_chart) === stableJson(base.chart) && (base.lyrics === undefined || (row.lyrics ?? null) === base.lyrics);
  const now = await read();
  if (now.error) return { error: now.error };
  if (!same(now.row)) return { error: null, stale: true };
  const at = now.row?.updated_at ?? null;
  const write = supabase.from('songs').update(changes).eq('id', songId);
  const { data: written, error } = await (at ? write.eq('updated_at', at) : write.is('updated_at', null)).select('id');
  if (error) return { error: error as unknown as Error };
  if (Array.isArray(written) && written.length > 0) return { error: null };
  const latest = await read();
  if (latest.error) return { error: latest.error };
  if (same(latest.row) && (latest.row?.updated_at ?? null) === at) {
    return { error: permissionError('The chord chart could not be saved. You may not have permission.') };
  }
  return { error: null, stale: true };
};

/** Columns bw_save_song_lyrics (189) writes with the lyrics. */
const LYRICS_RPC_FIELDS = new Set([
  'title', 'artist', 'genre', 'audio_url', 'chart_url', 'youtube_url', 'notes', 'bpm', 'key', 'duration_seconds', 'chord_chart',
]);

const saveLyricsWith = async (
  songId: string,
  lyrics: string | null,
  expected: string | null,
  extra: SongChanges | null,
): Promise<{ error: Error | null; conflict?: string | null }> => {
  try {
    const res = await supabase.rpc('bw_save_song_lyrics', {
      p_song_id: songId,
      p_lyrics: lyrics,
      p_expected: expected,
      ...(extra ? { p_fields: extra } : {}),
    });
    if (!res?.error) {
      const out = (res?.data ?? {}) as { saved?: boolean; lyrics?: string | null };
      if (out.saved === false) return { error: null, conflict: out.lyrics ?? null };
      return { error: null };
    }
    if (!isMissingFunction(res.error)) return { error: res.error as unknown as Error };
  } catch (error: any) {
    if (!isMissingFunction(error)) return { error };
  }
  // Database without 189 yet: compare, then write only over the row as it
  // was read. updated_at moves on every save (update_songs_updated_at), so a
  // bandmate's save between the read and the write makes it match no row.
  const read = async () => {
    const { data, error } = await supabase.from('songs').select('lyrics, updated_at').eq('id', songId).single();
    const row = (data ?? null) as { lyrics?: string | null; updated_at?: string | null } | null;
    return { error: error as unknown as Error | null, lyrics: row?.lyrics ?? null, updatedAt: row?.updated_at ?? null };
  };
  const now = await read();
  if (now.error) return { error: now.error };
  if (now.lyrics !== expected) return { error: null, conflict: now.lyrics };
  // One update: the lyrics and the other fields land together or not at all.
  const write = supabase.from('songs').update({ ...(extra ?? {}), lyrics }).eq('id', songId);
  const { data: written, error } = await (now.updatedAt ? write.eq('updated_at', now.updatedAt) : write.is('updated_at', null)).select('id');
  if (error) return { error: error as unknown as Error };
  if (Array.isArray(written) && written.length > 0) return { error: null };
  // Nothing written: changed meanwhile (or not this user's to change).
  const latest = await read();
  if (latest.error) return { error: latest.error };
  if (latest.lyrics === expected && latest.updatedAt === now.updatedAt) {
    return { error: permissionError('The lyrics could not be saved. You may not have permission.') };
  }
  return { error: null, conflict: latest.lyrics };
};
