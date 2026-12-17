/**
 * Adding a song (song editor redesign, 12-15): one way for the quick add
 * sheet, the song picker's "New song" and the repertoire. Adding takes ten
 * seconds; the rest is prepared on the song's own page.
 *   · the same song already in the library stops the add once (asked again,
 *     a second copy is added);
 *   · a pick from the built-in list kept as picked is saved as 'catalog';
 *   · an admin chooses Ready or Learning, a member's song is 'suggested'
 *     (the server tells the admins, 108);
 *   · the band gets the inbox note for an admin's song;
 *   · a recording is uploaded (a member's in their own folder) and removed
 *     again when the song isn't saved.
 */
import { supabase } from '@/lib/supabase';
import { createSong, NOT_ARCHIVED, type Song } from '@/lib/services/songs';
import { notifySongAdded } from '@/lib/services/notifications';
import { removeSongFiles, safeHttpsUrl, uploadSongFile } from '@/lib/services/songFiles';
import { normalizeLyrics } from '@/lib/songFormat';
import { lyricsTooLong, songIdentity } from '@/lib/songPayload';
import { joinGenres } from '@/lib/songGenres';
import { UserError } from '@/lib/userError';
import { t } from '@/lib/i18n';
import type { SongChart } from '@/lib/ireal';

/** A link sorted into the song's columns: Spotify, YouTube, or a recording link. */
export function linkFields(input: string): Pick<Partial<Song>, 'spotify_id' | 'youtube_url' | 'audio_url'> {
  const trimmed = input.trim();
  const spotify = trimmed.match(/spotify(?::|\.com\/)(?:.*?)track[:/]([a-zA-Z0-9]{10,40})/);
  if (spotify) return { spotify_id: spotify[1] };
  // Everything else must be an https link (no javascript:, data:, file: …).
  const url = safeHttpsUrl(trimmed);
  if (!url) return {};
  if (/(^|\.)(youtube\.com|youtu\.be)$/i.test(new URL(url).hostname)) return { youtube_url: url };
  return { audio_url: url };
}

/** Title of a song with the same title and artist in the band's library, if any. */
export async function findDuplicateSong(bandId: string, title: string, artist: string): Promise<string | null> {
  try {
    const wanted = songIdentity(title, artist);
    const { data } = await supabase
      .from('songs')
      .select('title, artist')
      .eq('band_id', bandId)
      // An archived song (catalogue clean-up) is not in the library any more.
      .or(NOT_ARCHIVED)
      .ilike('title', title.trim().replace(/[\\%_]/g, (c) => `\\${c}`));
    const hit = ((data || []) as Array<{ title: string; artist?: string | null }>).find((s) => songIdentity(s.title, s.artist) === wanted);
    return hit ? hit.title : null;
  } catch {
    return null; // offline: the save says so
  }
}

/** A file's name as a song title ("brooklyn_nights-demo.mp3" → "brooklyn nights demo"). */
export const titleFromFileName = (name: string) => name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

export interface QuickAddInput {
  bandId: string;
  isAdmin: boolean;
  userId?: string | null;
  /** The adder's name for the band's inbox note. */
  byName?: string;
  title: string;
  artist?: string;
  key?: string;
  bpm?: string;
  durationSeconds?: number;
  genre?: string | null;
  /** Admins: Ready (default) or Learning. Members always suggest. */
  status?: 'ready' | 'learning';
  lyrics?: string;
  chordChart?: SongChart | null;
  /** A recording to upload. */
  recording?: File | null;
  /** A chart / sheet music file to upload (picked with the recording). */
  chart?: File | null;
  /** A link: Spotify, YouTube or a recording. */
  link?: string;
  /** The built-in list's song, when one was picked. */
  catalog?: { title: string; artist: string } | null;
  /** Asked again after "already in your library": add a second copy. */
  allowDuplicate?: boolean;
}

export interface QuickAddResult {
  song?: Song;
  duplicateOf?: string;
  error?: Error;
}

export async function quickAddSong(input: QuickAddInput): Promise<QuickAddResult> {
  const title = input.title.trim();
  const artist = (input.artist || '').trim();
  if (!title) return { error: new UserError(t('Song title is required')) };
  const link = input.link?.trim() ? linkFields(input.link) : {};
  if (input.link?.trim() && Object.keys(link).length === 0) return { error: new UserError(t('Links must start with https://')) };
  const lyrics = input.lyrics?.trim() ? normalizeLyrics(input.lyrics) : '';
  if (lyrics && lyricsTooLong(lyrics)) return { error: new UserError(t('The lyrics are too long to save. Shorten them on the song’s page.')) };

  if (!input.allowDuplicate) {
    const dup = await findDuplicateSong(input.bandId, title, artist);
    if (dup) return { duplicateOf: dup };
  }

  const uploaded: string[] = [];
  try {
    // A member's files for a song they suggest go in their own folder (108).
    const upload = async (file: File) => {
      const up = await uploadSongFile(input.bandId, file, input.isAdmin ? undefined : { suggestedBy: input.userId });
      if (up.error) throw up.error;
      uploaded.push(up.ref);
      return up.ref;
    };
    const audio = input.recording ? await upload(input.recording) : undefined;
    const chartRef = input.chart ? await upload(input.chart) : undefined;
    const bpm = parseInt(input.bpm || '', 10);
    const suggested = !input.isAdmin;
    const fromCatalog = !!input.catalog && input.catalog.title === title && input.catalog.artist === artist;
    const row: Partial<Song> = {
      band_id: input.bandId,
      title,
      ...(artist ? { artist } : {}),
      ...(input.key?.trim() ? { key: input.key.trim() } : {}),
      ...(bpm > 0 ? { bpm } : {}),
      ...(input.durationSeconds && input.durationSeconds > 0 ? { duration_seconds: input.durationSeconds } : {}),
      ...(input.genre ? { genre: joinGenres([input.genre]) ?? undefined } : {}),
      ...(lyrics ? { lyrics: lyrics.replace(/\s+$/, '') } : {}),
      ...(input.chordChart ? { chord_chart: input.chordChart as unknown as Song['chord_chart'] } : {}),
      ...link,
      ...(audio ? { audio_url: audio } : {}),
      ...(chartRef ? { chart_url: chartRef } : {}),
      status: suggested ? 'suggested' : input.status ?? 'ready',
      priority: 'medium',
      source: fromCatalog ? 'catalog' : 'manual',
    };
    const { data, error } = await createSong(row);
    if (error || !data) throw error ?? new Error('not saved');
    uploaded.length = 0; // saved: the file belongs to the song now
    // Inbox note to the rest of the band (no push). A suggested song reaches
    // the admins from the server instead (108: push + review).
    if (!suggested) void notifySongAdded(input.bandId, { id: data.id, title: data.title || title, artist: data.artist ?? undefined }, { suggested, byName: input.byName });
    return { song: data };
  } catch (error) {
    if (uploaded.length) await removeSongFiles(uploaded);
    return { error: error as Error };
  }
}
