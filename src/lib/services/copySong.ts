import { supabase } from '@/lib/supabase';
import { songIdentity } from '@/lib/songPayload';
import { removeSongFiles, SONG_FILES_BUCKET } from '@/lib/services/songFiles';
import { hasTwoFiles, NOT_ARCHIVED } from '@/lib/services/songs';
import { isTrackFile } from '@/lib/songAudio';
import { audioKey } from '@/lib/tempoMap';
import { newLocalId } from '@/lib/sessionUser';
import { copyPages } from '@/lib/services/songPages';

/**
 * Copy a song to my other bands (Dec 20 feedback, case 55).
 *
 * For each band: the song's own stored files (recording, chart) are copied
 * into that band's folder first (its members can't read the first band's),
 * then migration 284's bw_copy_song_to_band makes the copy on the server:
 * admin of both bands, everything the band shares, never My notes. A band
 * whose copy failed leaves no stray file behind (what was copied for it is
 * removed through 197's claim, as every song file delete; one that can't be
 * claimed is collected by 197's sweep).
 *
 * The copy's id is made here, before the first try (`ids`, kept by the sheet):
 * when the answer to a copy that went through is lost, Try again finds that
 * copy instead of making another (audit of #725, M2).
 */
export interface CopySource {
  id: string;
  band_id: string;
  title: string;
  artist?: string | null;
  audio_url?: string | null;
  /** The second file (335), and its timings: they go once the copy is there. */
  other_audio_url?: string | null;
  other_audio_timing?: Record<string, unknown> | null;
  chart_url?: string | null;
}

export interface CopyResult {
  copied: string[];
  failed: string[];
  error: unknown;
}

const PREFIX = `sb://${SONG_FILES_BUCKET}/`;
const UUID_PREFIX = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)-/i;

/** `sb://song-files/<band>/…/<id>-<name>` → `<target>/<audio|chart>/<new id>-<name>` (the field's own folder). */
const targetPath = (ref: string, bandId: string, kind: 'audio' | 'track' | 'chart') => {
  const parts = ref.slice(PREFIX.length).split('/');
  const file = parts[parts.length - 1] || 'file';
  return `${bandId}/${kind}/${newLocalId()}-${file.replace(UUID_PREFIX, '') || 'file'}`;
};

async function copyToBand(song: CopySource, bandId: string, ids: CopyIds): Promise<{ id?: string; error?: unknown }> {
  const tried = ids.get(bandId);
  if (tried) {
    // Tried before: the copy may be there already. Not known (no signal): not tried again.
    const { data, error } = await supabase.from('songs').select(song.other_audio_url ? 'id, chart_url, other_audio_url' : 'id, chart_url').eq('id', tried).maybeSingle();
    if (error) return { error };
    // Made, but the signal went before its second file: that one is still to go.
    const there = data as { chart_url?: string | null; other_audio_url?: string | null } | null;
    if (there) {
      const second = there.other_audio_url ? { id: tried } : await withSecondFile(song, bandId, tried);
      return second.error ? second : withItsPages(song, bandId, tried, there.chart_url ?? null);
    }
  }
  const id = tried ?? newLocalId();
  ids.set(bandId, id);
  const bucket = supabase.storage.from(SONG_FILES_BUCKET);
  const made: string[] = [];
  const refs: Record<'audio' | 'chart', string | null> = { audio: null, chart: null };
  for (const [field, kind] of [
    ['audio_url', 'audio'],
    ['chart_url', 'chart'],
  ] as const) {
    const ref = song[field];
    if (!ref || !ref.startsWith(PREFIX)) continue;
    const to = targetPath(ref, bandId, kind === 'audio' && isTrackFile(ref) ? 'track' : kind);
    const { error } = await bucket.copy(ref.slice(PREFIX.length), to);
    if (error) {
      if (made.length) await removeSongFiles(made.map((p) => `${PREFIX}${p}`));
      return { error };
    }
    made.push(to);
    refs[kind] = `${PREFIX}${to}`;
  }
  const { data, error } = await supabase.rpc('bw_copy_song_to_band', {
    p_song_id: song.id,
    p_band_id: bandId,
    p_audio_url: refs.audio,
    p_chart_url: refs.chart,
    // The tempo map and the track's sections are keyed by the recording's
    // path: they follow the copied recording (the server swaps the key).
    p_audio_key_from: refs.audio && song.audio_url ? audioKey(song.audio_url) : null,
    p_audio_key_to: refs.audio ? audioKey(refs.audio) : null,
    p_new_id: id,
  });
  if (error) {
    if (made.length) await removeSongFiles(made.map((p) => `${PREFIX}${p}`));
    return { error };
  }
  const second = await withSecondFile(song, bandId, data as string);
  return second.error ? second : withItsPages(song, bandId, data as string, refs.chart);
}

/** The pages added to its score (336). When they can't be copied the band counts as failed: Try again adds only these. */
async function withItsPages(song: CopySource, bandId: string, id: string, chart: string | null): Promise<{ id?: string; error?: unknown }> {
  return (await copyPages(song, { id, band_id: bandId, chart_url: chart })) ? { id } : { error: new Error('pages not copied') };
}

/**
 * The song's second file (335), copied and written on the copy just made, with its own timings. When it can't
 * be, nothing nobody uses is left behind and the band counts as failed: Try again finds the copy and adds only this.
 */
async function withSecondFile(song: CopySource, bandId: string, id: string): Promise<{ id?: string; error?: unknown }> {
  const from = song.other_audio_url;
  if (!from) return { id };
  let to = from;
  if (from.startsWith(PREFIX)) {
    const path = targetPath(from, bandId, isTrackFile(from) ? 'track' : 'audio');
    const { error } = await supabase.storage.from(SONG_FILES_BUCKET).copy(from.slice(PREFIX.length), path);
    if (error) return { error };
    to = `${PREFIX}${path}`;
  }
  const { data, error } = await supabase
    .from('songs')
    .update({ other_audio_url: to, other_audio_timing: timingFor(song.other_audio_timing, from, to) })
    .eq('id', id)
    .select('id');
  if (!error && data?.length) return { id };
  if (to !== from) await removeSongFiles([to]);
  return { error: error ?? new Error('second file not written') };
}

/** A file's timings for its copy: the tempo map and the sections name the file they were made on. */
function timingFor(timing: Record<string, unknown> | null | undefined, from: string, to: string): Record<string, unknown> | null {
  if (!timing) return null;
  const [a, b] = [audioKey(from), audioKey(to)];
  return Object.fromEntries(Object.entries(timing).map(([k, v]) => [k, v && typeof v === 'object' && (v as { audio?: unknown }).audio === a ? { ...v, audio: b } : v]));
}

/** Band id → the id of its copy, made on the first try and kept for the next ones. */
export type CopyIds = Map<string, string>;

/** Copies the song to each band, one after the other; says which worked. */
export async function copySongToBands(song: CopySource, bandIds: string[], ids: CopyIds = new Map()): Promise<CopyResult> {
  const copied: string[] = [];
  const failed: string[] = [];
  let error: unknown = null;
  // The files as they are now: another admin may have changed the recording since this page loaded.
  const { data: now } = await supabase.from('songs').select(hasTwoFiles() ? 'audio_url, chart_url, other_audio_url, other_audio_timing' : 'audio_url, chart_url').eq('id', song.id).maybeSingle();
  const source: CopySource = now ? { ...song, ...(now as unknown as Partial<CopySource>) } : song;
  for (const bandId of bandIds) {
    const res = await copyToBand(source, bandId, ids);
    if (res.error) {
      failed.push(bandId);
      error ??= res.error;
    } else copied.push(bandId);
  }
  return { copied, failed, error };
}

/** The bands (of these) that already have this song: same title and artist, as the library's duplicate check. */
export async function bandsWithSong(bandIds: string[], title: string, artist?: string | null): Promise<Set<string>> {
  if (!bandIds.length) return new Set();
  const { data, error } = await supabase
    .from('songs')
    .select('band_id, title, artist')
    .in('band_id', bandIds)
    .or(NOT_ARCHIVED)
    .ilike('title', title.trim().replace(/[\\%_]/g, (c) => `\\${c}`));
  if (error) throw error;
  const want = songIdentity(title, artist);
  return new Set(
    ((data || []) as Array<{ band_id: string; title: string; artist: string | null }>)
      .filter((r) => songIdentity(r.title, r.artist) === want)
      .map((r) => r.band_id),
  );
}
