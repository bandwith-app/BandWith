import { supabase } from '@/lib/supabase';
import { songIdentity } from '@/lib/songPayload';
import { removeSongFiles, SONG_FILES_BUCKET } from '@/lib/services/songFiles';
import { NOT_ARCHIVED } from '@/lib/services/songs';
import { audioKey } from '@/lib/tempoMap';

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
 */
export interface CopySource {
  id: string;
  band_id: string;
  title: string;
  artist?: string | null;
  audio_url?: string | null;
  chart_url?: string | null;
}

export interface CopyResult {
  copied: string[];
  failed: string[];
  error: unknown;
}

const PREFIX = `sb://${SONG_FILES_BUCKET}/`;
const UUID_PREFIX = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)-/i;

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}`);

/** `sb://song-files/<band>/…/<id>-<name>` → `<target>/<audio|chart>/<new id>-<name>` (the field's own folder). */
const targetPath = (ref: string, bandId: string, kind: 'audio' | 'chart') => {
  const parts = ref.slice(PREFIX.length).split('/');
  const file = parts[parts.length - 1] || 'file';
  return `${bandId}/${kind}/${newId()}-${file.replace(UUID_PREFIX, '') || 'file'}`;
};

async function copyToBand(song: CopySource, bandId: string): Promise<{ id?: string; error?: unknown }> {
  const bucket = supabase.storage.from(SONG_FILES_BUCKET);
  const made: string[] = [];
  const refs: Record<'audio' | 'chart', string | null> = { audio: null, chart: null };
  for (const [field, kind] of [
    ['audio_url', 'audio'],
    ['chart_url', 'chart'],
  ] as const) {
    const ref = song[field];
    if (!ref || !ref.startsWith(PREFIX)) continue;
    const to = targetPath(ref, bandId, kind);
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
  });
  if (error) {
    if (made.length) await removeSongFiles(made.map((p) => `${PREFIX}${p}`));
    return { error };
  }
  return { id: data as string };
}

/** Copies the song to each band, one after the other; says which worked. */
export async function copySongToBands(song: CopySource, bandIds: string[]): Promise<CopyResult> {
  const copied: string[] = [];
  const failed: string[] = [];
  let error: unknown = null;
  for (const bandId of bandIds) {
    const res = await copyToBand(song, bandId);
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
