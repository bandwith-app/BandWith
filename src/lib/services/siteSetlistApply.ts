/**
 * The setlist waiting from the website (siteSetlist.ts) → a band's repertoire
 * and a setlist, written as the signed-in admin with the usual services.
 *
 * A song already in the repertoire is used as it is, never added again and
 * never changed (an archived one is restored only on the person's yes; a
 * suggested one stays a suggestion, which an admin approves in Songs). The ids
 * of what is new are made here and remembered before anything is sent, with
 * what was taken off and typed, so a failed or half-answered save can be run
 * again without a second song or setlist.
 */
import { supabase } from '../supabase';
import { deviceAccount, sameAccount } from '../deviceAccount';
import { newUuid } from '../uuid';
import { syncAll } from '../offline/syncAll';
import { getPendingMutations } from '../offline/syncQueue';
import { t } from '../i18n';
import { listIdentity } from '../songListImport';
import {
  addedSiteSetlists,
  clearSiteSetlist,
  forgetAddedSiteSetlist,
  rememberAddedSiteSetlist,
  restoreSiteSetlist,
  saveSiteProgress,
  siteAbout,
  siteSetlistRows,
  siteTitleKey,
  siteTitles,
  waitingSiteSetlist,
  type SiteList,
  type SiteProgress,
  type SiteSong,
  type SiteSongDetails,
  type WaitingSiteSetlist,
} from '../siteSetlist';
import { marksOf } from '../songPage/myMarks';
import { readAllPages } from './allPages';
import * as songs from './songs';

export type { SiteSongDetails };

export interface SiteApplyOptions {
  /** Only these songs (title keys); kept for a retry. */
  include?: ReadonlySet<string>;
  /** What the person gave for a song in the onboarding, over the list's own; kept for a retry. */
  own?: ReadonlyMap<string, SiteSongDetails>;
  /** The person's yes: archived songs of the list come back to the repertoire. */
  restore?: boolean;
}

/** What a save wrote, so Undo can tell what has been used or changed since. */
export interface SiteWritten {
  setlist: { name: string; description: string; rows: { song_id: string; set_number: number; notes: string | null }[] };
  songs: Record<string, ReturnType<typeof songRow>>;
}

export type SiteApplyResult =
  | {
      ok: true;
      bandId: string;
      setlistId: string;
      name: string;
      keys: string[];
      createdIds: string[];
      /** Archived songs brought back on the person's yes. */
      restoredIds: string[];
      written: SiteWritten;
      entry: WaitingSiteSetlist;
    }
  /**
   * `songsAdded`: the new songs are in, the setlist is not. `emptyLeft`: an empty
   * setlist of that name stayed behind. `restored`: archived songs already back.
   */
  | { ok: false; offline: boolean; songsAdded: boolean; emptyLeft?: string; restored?: number; error: Error };

/** The setlist's name: the event, else the band written over the list. */
export const siteSetlistName = (list: SiteList): string => list.event || list.band || t('My setlist');

/**
 * Shown under the setlist's title: what the app's setlist has no field for
 * (whose list it was, set names, lengths, breaks, the encore), in its own set
 * numbers.
 */
function description(list: SiteList, include?: ReadonlySet<string>): string {
  const name = siteSetlistName(list);
  const rows = siteSetlistRows(list, include);
  const lines = [...new Set(rows.map((r) => r.set))].flatMap((number) => {
    const row = rows.find((r) => r.set === number)!;
    const set = list.sets[row.from];
    const bits = row.encore ? [t('Encore')] : [set.name, set.target ? `${set.target} min` : ''];
    // The break comes after the set and its encore.
    const last = !rows.some((r) => r.from === row.from && r.set > number);
    if (last && set.rest && rows.some((r) => r.from > row.from)) bits.push(t('{count} min break', { count: set.rest }));
    const said = bits.filter(Boolean);
    return said.length ? [[t('Set {n}', { n: number }), ...said].join(' · ')] : [];
  });
  return siteAbout(new Set(rows.map((r) => r.set)).size, [list.band, list.event].filter((x) => x && x !== name), lines);
}

type Known = { id: string; title: string; artist?: string | null; status?: string | null };

async function readLibrary(bandId: string): Promise<Known[]> {
  // Every page: past 1,000 songs the same one must still be recognized.
  const { data, error } = await readAllPages<Known>((from, to) =>
    supabase.from('songs').select('id, title, artist, status').eq('band_id', bandId).order('id').range(from, to));
  if (error || !data) throw error ?? new Error('not read');
  return data;
}

/** Songs added to this band on this device with no signal, not on the server yet. */
async function waitingSongs(bandId: string): Promise<Known[]> {
  const queue = await getPendingMutations().catch(() => []);
  return queue.filter((m) => m.type === 'create_song' && m.payload?.bandId === bandId).map((m) => m.payload.row as Known);
}

const rank = (s: Known) => (s.status === 'archived' ? 2 : s.status === 'suggested' ? 1 : 0);
const artistKey = (artist?: string | null) => listIdentity('', artist);

/**
 * The repertoire's song for a title of the list. Another artist is another
 * song, but only when both say who plays it.
 */
function matches(library: Known[], artists: (string | undefined)[]) {
  const byTitle = new Map<string, Known[]>();
  for (const s of library) {
    const key = siteTitleKey(s.title);
    byTitle.set(key, [...(byTitle.get(key) ?? []), s]);
  }
  return (key: string, artist = artists[0]): Known | undefined => {
    const there = (byTitle.get(key) ?? []).slice().sort((a, b) => rank(a) - rank(b));
    if (!artist) return there[0];
    return there.find((s) => artistKey(s.artist) === artistKey(artist)) ?? there.find((s) => !s.artist?.trim());
  };
}

const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export interface SitePreview {
  total: number;
  added: number;
  known: number;
  archived: number;
  suggested: number;
  error?: Error;
}

export async function previewSiteSetlist(bandId: string, entry: WaitingSiteSetlist): Promise<SitePreview> {
  const before = entry.progress[bandId];
  const titles = siteTitles(entry.list).filter((x) => !before?.include || before.include.includes(x.key));
  const out: SitePreview = { total: titles.length, added: 0, known: 0, archived: 0, suggested: 0 };
  try {
    const library = await readLibrary(bandId);
    const find = matches([...library, ...(await waitingSongs(bandId))], []);
    // What a save already began adding still counts as new.
    const mine = new Set(Object.values(before?.songIds ?? {}));
    for (const { key } of titles) {
      const there = find(key, before?.own?.[key]?.artist);
      if (!there || mine.has(there.id)) out.added += 1;
      else if (there.status === 'archived') out.archived += 1;
      else if (there.status === 'suggested') out.suggested += 1;
      else out.known += 1;
    }
  } catch (error) {
    out.error = error as Error;
  }
  return out;
}

/** songs.key holds 10 characters; a longer one goes with the note. */
function songRow(id: string, bandId: string, userId: string, song: SiteSong, own: SiteSongDetails | undefined) {
  const key = own?.key || song.key || null;
  const long = !!key && key.length > 10;
  return {
    id,
    band_id: bandId,
    added_by: userId,
    source: 'import' as const,
    title: song.title,
    artist: own?.artist || null,
    key: long ? null : key,
    bpm: own?.bpm || song.bpm || null,
    duration_seconds: own?.duration || song.duration || null,
    genre: own?.genre || null,
    notes: [long ? key : null, song.note].filter(Boolean).join(' · ') || null,
    lyrics: own?.lyrics || null,
    chord_chart: own?.chordChart || null,
  };
}

const running = new Map<string, Promise<SiteApplyResult>>();

/** Saves the waiting list into the band. One at a time per band; run again after a failure. */
export function applySiteSetlist(bandId: string, options: SiteApplyOptions = {}): Promise<SiteApplyResult> {
  const going = running.get(bandId);
  if (going) return going;
  const run = save(bandId, options).finally(() => running.delete(bandId));
  running.set(bandId, run);
  return run;
}

/** What was taken off and typed, and the ids to come: on the device before anything is sent. */
export function keepSiteChoices(bandId: string, options: SiteApplyOptions, userId?: string | null): SiteProgress | null {
  const entry = waitingSiteSetlist();
  if (!entry) return null;
  const before = entry.progress[bandId];
  const include = options.include ? [...options.include] : before?.include;
  const own = options.own ? { ...before?.own, ...Object.fromEntries(options.own) } : before?.own;
  const progress: SiteProgress = {
    setlistId: before?.setlistId ?? newUuid(),
    songIds: { ...before?.songIds },
    ...(include ? { include } : {}),
    ...(own ? { own } : {}),
    ...(before?.restored ? { restored: before.restored } : {}),
  };
  saveSiteProgress(entry.id, bandId, progress, userId);
  return progress;
}

async function save(bandId: string, options: SiteApplyOptions): Promise<SiteApplyResult> {
  let songsAdded = false;
  let emptyLeft: string | undefined;
  /** Songs of the list this save, or one before it, took out of the archive. */
  const back = new Set<string>();
  const fail = (error: unknown): SiteApplyResult => ({
    ok: false, offline: offline(), songsAdded, ...(emptyLeft ? { emptyLeft } : {}), ...(back.size ? { restored: back.size } : {}), error: error as Error,
  });
  try {
    const entry = waitingSiteSetlist();
    if (!entry) return fail(new Error('No setlist waiting'));
    const still = sameAccount();
    const left = () => {
      if (!still()) throw new Error('The account changed');
    };
    const progress = keepSiteChoices(bandId, options, deviceAccount());
    if (!progress) return fail(new Error('No setlist waiting'));
    if (offline()) return fail(new Error('offline'));
    const { data: auth } = await supabase.auth.getUser();
    left();
    const userId = auth?.user?.id;
    if (!userId) return fail(new Error('Not authenticated'));
    saveSiteProgress(entry.id, bandId, progress, userId);

    const include = progress.include ? new Set(progress.include) : undefined;
    const order = siteSetlistRows(entry.list, include);
    if (!order.length) return fail(new Error('No songs'));
    const titles = siteTitles(entry.list).filter((x) => !include || include.has(x.key));

    // Added here with no signal and still waiting: they go first, or the same song would come in twice.
    const waits = async () => (await waitingSongs(bandId)).some((s) => titles.some((x) => x.key === siteTitleKey(s.title)));
    if (await waits()) {
      await syncAll();
      left();
      if (await waits()) throw new Error('A song of the list is still waiting to be sent');
    }
    const library = await readLibrary(bandId);
    left();
    const ids = new Set(library.map((s) => s.id));
    const find = matches(library, []);
    const existing = (key: string) => find(key, progress.own?.[key]?.artist);
    const fresh = titles.filter(({ key }) => !existing(key) && !ids.has(progress.songIds[key]));
    for (const { key } of fresh) progress.songIds[key] ??= newUuid();
    saveSiteProgress(entry.id, bandId, progress, userId);
    const rowOf = ({ key, song }: { key: string; song: SiteSong }) => songRow(progress.songIds[key], bandId, userId, song, progress.own?.[key]);
    for (let i = 0; i < fresh.length; i += 100) {
      const { error } = await songs.insertSongRows(fresh.slice(i, i + 100).map(rowOf), true);
      if (error) throw error;
      songsAdded = true;
      left();
    }
    const idOf = (key: string) => (ids.has(progress.songIds[key]) ? progress.songIds[key] : (existing(key)?.id ?? progress.songIds[key]));
    // Songs a try before this one added count as well.
    songsAdded = songsAdded || Object.values(progress.songIds).some((id) => ids.has(id));

    for (const s of library) if (progress.restored?.includes(s.id) && s.status !== 'archived') back.add(s.id);
    if (options.restore) {
      const archived = [...new Set(titles.flatMap(({ key }) => {
        const there = existing(key);
        return there?.status === 'archived' ? [there.id] : [];
      }))];
      // On the device before the first update: a half-done restore is still known.
      progress.restored = [...new Set([...(progress.restored ?? []), ...archived])];
      saveSiteProgress(entry.id, bandId, progress, userId);
      for (const id of archived) {
        const { error } = await songs.updateSong(id, { status: 'learning' });
        if (error) throw error;
        back.add(id);
        left();
      }
    }

    const name = siteSetlistName(entry.list);
    const about = description(entry.list, include);
    const found = await supabase.from('setlists').select('id').eq('id', progress.setlistId).maybeSingle();
    if (found.error) throw found.error;
    left();
    if (!found.data) {
      const made = await songs.createSetlist({ id: progress.setlistId, band_id: bandId, name, description: about, is_template: false });
      if (made.error) throw made.error;
      left();
    }
    // Only into a setlist with no songs yet: a try whose answer was lost may have
    // filled it, and the band may have changed it since. Then it stays as it is.
    const saved = await songs.replaceSetlistSongs(
      progress.setlistId,
      order.map((r) => ({ song_id: idOf(r.key), set_number: r.set, ...(r.song.note ? { notes: r.song.note } : {}) })),
      { expected: { songs: [] } },
    );
    if (saved.error) {
      left();
      // Made just now and without its songs: taken away, else said by name (the retry fills it).
      if (!found.data && (await songs.deleteSetlist(progress.setlistId)).error) emptyLeft = name;
      throw saved.error;
    }

    rememberAddedSiteSetlist(entry.hash, bandId, progress.setlistId);
    clearSiteSetlist(entry.id);
    const made = titles.filter((x) => progress.songIds[x.key]);
    return {
      ok: true,
      bandId,
      setlistId: progress.setlistId,
      name,
      keys: titles.map((x) => x.key),
      createdIds: made.map((x) => progress.songIds[x.key]),
      restoredIds: [...back],
      written: {
        setlist: { name, description: about, rows: order.map((r) => ({ song_id: idOf(r.key), set_number: r.set, notes: r.song.note ?? null })) },
        songs: Object.fromEntries(made.map((x) => [progress.songIds[x.key], rowOf(x)])),
      },
      entry,
    };
  } catch (error) {
    return fail(error);
  }
}

/* ── Undo ── */

type Row = Record<string, unknown>;

/** `.in()` lists go in hundreds, as everywhere in the app. */
const inHundreds = async (ids: string[], query: (some: string[]) => PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> => {
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += 100) out.push(...(await read(query(ids.slice(i, i + 100)))));
  return out;
};

const read = async (query: PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> => {
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Row[];
};

const filled = (v: unknown) =>
  v != null && v !== '' && v !== false && !(typeof v === 'object' && Object.keys(v as object).length === 0);

/** Changed after it was made, or holding something the list never gave it. */
function touched(now: Row, made: SiteWritten['songs'][string]): boolean {
  const same = (['title', 'artist', 'key', 'bpm', 'duration_seconds', 'genre', 'notes'] as const).every((f) => (now[f] ?? null) === made[f]);
  const holds = ['lyrics', 'chord_chart', 'chart_url', 'audio_url', 'youtube_url', 'spotify_id', 'apple_music_id', 'time_signature',
    'line_timing', 'tempo_map', 'arrangement', 'vocal_parts', 'category', 'times_played', 'last_played_at'].some((f) => filled(now[f]) && now[f] !== 0);
  const edited = !!now.updated_at && !!now.created_at && now.updated_at !== now.created_at;
  return !same || holds || edited || (now.status ?? 'learning') !== 'learning';
}

/** The setlist was edited since, or a gig or rehearsal plays it. */
function setlistInUse(now: Row, rows: Row[], events: Row[], written: SiteWritten['setlist']): boolean {
  if (events.length) return true;
  if (now.name !== written.name || (now.description ?? '') !== written.description) return true;
  if (rows.length !== written.rows.length) return true;
  const sorted = [...rows].sort((a, b) => Number(a.position) - Number(b.position));
  return sorted.some((r, i) => {
    const w = written.rows[i];
    return r.song_id !== w.song_id || (r.set_number ?? 1) !== w.set_number || (r.notes ?? null) !== w.notes
      || filled(r.vocal_parts) || filled(r.start_cue) || filled(r.arrangement);
  });
}

export interface SiteUndone {
  error: Error | null;
  /** It failed before anything was removed. */
  untouched?: boolean;
  /** Songs left in the repertoire because they are in use. */
  keptSongs?: number;
  /** The setlist stayed: edited since, or on a gig or rehearsal. */
  keptSetlist?: boolean;
  /** The new songs stayed: others in the band may have written on them. */
  songsStay?: boolean;
}

/**
 * Whether the signed-in person is the band's only active member, read now. A
 * teammate's private notes and files on a song can't be seen from here, so
 * with anyone else (or no answer) Undo leaves the songs.
 */
export const siteUndoAlone = (bandId: string): Promise<boolean> => readAlone(bandId).catch(() => false);

/** The same, throwing when it can't be read. */
async function readAlone(bandId: string): Promise<boolean> {
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || !auth?.user?.id) throw error ?? new Error('Not authenticated');
  // An empty flag counts as active, as in the database rules.
  const members = (await read(supabase.from('band_members').select('user_id, is_active').eq('band_id', bandId))).filter((m) => m.is_active !== false);
  return members.length === 1 && members[0].user_id === auth.user.id;
}

/**
 * Removes the setlist, and for a person alone in the band the songs that save
 * added, except what has been used or changed since. Everything is read again
 * first: if that fails, nothing is deleted. The list waits again, unless its
 * setlist stayed. `keepSongs`: the person was told the songs stay.
 */
export async function undoSiteSetlist(
  result: Extract<SiteApplyResult, { ok: true }>,
  userId: string,
  options: { keepSongs?: boolean } = {},
): Promise<SiteUndone> {
  if (offline()) return { error: new Error('offline'), untouched: true };
  let removing = false;
  try {
    const { bandId, setlistId, createdIds, written } = result;
    const found = await supabase.from('setlists').select('id, name, description').eq('id', setlistId).maybeSingle();
    if (found.error) throw found.error;
    const rows = await read(supabase.from('setlist_songs').select('*').eq('setlist_id', setlistId));
    const events = await read(supabase.from('events').select('id').eq('setlist_id', setlistId));
    const keptSetlist = !!found.data && setlistInUse(found.data as Row, rows, events, written.setlist);

    const unused: string[] = [];
    let keptSongs = 0;
    // Promised that the songs go: not knowing who else is in the band stops it all, to be tried again.
    const alone = !!createdIds.length && !options.keepSongs && (await readAlone(bandId));
    if (alone) {
      const now = await inHundreds(createdIds, (some) => supabase.from('songs').select('*').in('id', some));
      const hanging = await Promise.all(
        (['setlist_songs', 'song_suggestions', 'rehearsal_notes', 'song_personal_notes', 'song_personal_files'] as const).map((table) =>
          inHundreds(createdIds, (some) => supabase.from(table).select(table === 'setlist_songs' ? 'song_id, setlist_id' : 'song_id').in('song_id', some))),
      );
      const polls = await read(supabase.from('rehearsal_polls').select('focus_song_ids').eq('band_id', bandId));
      const used = new Set<unknown>([
        ...hanging.flat().filter((r) => r.setlist_id !== setlistId || keptSetlist).map((r) => r.song_id),
        ...polls.flatMap((p) => (Array.isArray(p.focus_song_ids) ? p.focus_song_ids : [])),
        // My pencil on it: whole on this device (myMarks.ts).
        ...createdIds.filter((id) => marksOf(id).length > 0),
      ]);
      for (const song of now) {
        const id = song.id as string;
        if (used.has(id) || touched(song, written.songs[id])) keptSongs += 1;
        else unused.push(id);
      }
    }

    removing = true;
    if (found.data && !keptSetlist) {
      const gone = await songs.deleteSetlist(setlistId);
      if (gone.error) throw gone.error;
    }
    if (unused.length) {
      const gone = await songs.deleteSongs(unused);
      if (gone.error) throw gone.error;
    }
    if (!keptSetlist) {
      // Back in the archive, unless someone moved it on since.
      for (const id of result.restoredIds) {
        const { error } = await supabase.from('songs').update({ status: 'archived' }).eq('id', id).eq('status', 'learning');
        if (error) throw error;
      }
      forgetAddedSiteSetlist(result.entry.hash, bandId);
      restoreSiteSetlist(result.entry, userId);
    }
    return { error: null, keptSongs, keptSetlist, ...(createdIds.length && !alone ? { songsStay: true } : {}) };
  } catch (error) {
    return { error: error as Error, ...(removing ? {} : { untouched: true }) };
  }
}

/* ── the same link again ── */

export interface AddedFound {
  bandId: string;
  setlistId: string;
  name: string;
}

/** The setlist this list was already added as, in one of these bands; a deleted one is forgotten. */
export async function findAddedSiteSetlist(
  entry: WaitingSiteSetlist,
  bandIds: readonly string[],
): Promise<{ found: AddedFound | null; added: string[]; error?: Error }> {
  let found: AddedFound | null = null;
  /** The bands that still have it. */
  const added: string[] = [];
  for (const record of addedSiteSetlists(entry.hash).filter((r) => bandIds.includes(r.b)).reverse()) {
    const { data, error } = await supabase.from('setlists').select('id, name').eq('id', record.s).maybeSingle();
    if (error) return { found: null, added, error: error as unknown as Error };
    if (!data) {
      forgetAddedSiteSetlist(entry.hash, record.b);
      continue;
    }
    added.push(record.b);
    found ??= { bandId: record.b, setlistId: record.s, name: (data as { name: string }).name };
  }
  return { found, added };
}
