/**
 * "To practice" opens the song for real (case 57, 12-20 feedback): before,
 * with no network the list closed and nothing opened (from Home nothing
 * happened at all), and on a slow network the song came up later with no
 * sign of life.
 *
 * Now the reader opens at once on the song's title, saying it is loading;
 * then the song, ready to practice. With no network: the copy kept on this
 * phone (the repertoire saved for offline use), marked "Offline copy". With
 * no copy either, the reader says why and offers Try again. It never
 * closes by itself.
 */
import { supabase } from './supabase';
import { currentLyricsDoc, openLyrics, type LyricsDoc } from './lyrics';
import { practiceDocOf, type PracticeSongRow } from './practiceSession';
import { readRepertoire } from './offline/repertoire';
import { waitingSongEdit } from './offline/repertoireQueue';
import { withSongEdit } from './offline/songEditReplay';
import { isOfflineError, isServerUnreachable } from './offline/networkErrors';
import { songFullColumns } from './services/songs';
import { t } from './i18n';

export const SONG_NOT_ON_PHONE = () => t('This song isn’t saved on this device yet. Connect to the internet to open it.');
export const SONG_NOT_READ = () => t('Couldn’t open this song. Check your connection and try again.');

export const SONG_GONE = () => t('This song isn’t in the band’s repertoire any more.');

/** The song on its own page (Repertoire 2.0) instead of the reader: AuthenticatedApp opens it, and its Back comes back here. */
type OpenSongPage = (song: { id: string; bandId: string; title: string | null }) => void;
let openPage: OpenSongPage | null = null;
export const setSongPageOpener = (open: OpenSongPage | null): void => {
  openPage = open;
};

/** The copy of the song kept on this phone for offline use, if any. */
export async function keptSong(userId: string | null | undefined, bandId: string, songId: string): Promise<PracticeSongRow | null> {
  try {
    const kept = await readRepertoire(userId, bandId);
    const song = kept?.songs.find((s) => s.id === songId);
    // With what was changed here and still waits to be sent.
    const edit = song ? await waitingSongEdit(songId) : null;
    return ((song && edit ? withSongEdit(song, edit) : song) as PracticeSongRow | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Open a band song in the reader to practice it. Resolves true when the
 * song (or its offline copy) is shown, false when it couldn't be (the
 * reader then says why, with Try again) or another song was opened meanwhile.
 */
export async function openPracticeSong(songId: string, bandId: string, opts: { title?: string | null; userId?: string | null; /** The band has the new song page (useSongPageV2). */ page?: boolean } = {}): Promise<boolean> {
  const title = opts.title?.trim() || '';
  if (opts.page && openPage) {
    openPage({ id: songId, bandId, title: title || null });
    return true;
  }
  const retry = () => void openPracticeSong(songId, bandId, opts);
  const pending: LyricsDoc = { songId, bandId, title, lyrics: '', loading: true };
  openLyrics(pending);
  // Still this song in the reader (closed, or another opened meanwhile: nothing to do).
  const still = () => currentLyricsDoc() === pending;

  let row: PracticeSongRow | null = null;
  let failure: unknown = null;
  try {
    const { data, error } = await supabase.from('songs').select(songFullColumns()).eq('id', songId).maybeSingle();
    if (error) failure = error;
    else row = (data as PracticeSongRow | null) ?? null;
  } catch (e) {
    failure = e;
  }
  if (!still()) return false;
  if (row) {
    openLyrics(practiceDocOf({ ...row, band_id: row.band_id ?? bandId }));
    return true;
  }
  if (!failure) {
    // Read, and not there: removed from the band since.
    openLyrics({ ...pending, loading: false, failed: SONG_GONE() });
    return false;
  }
  const offline = isOfflineError(failure) || isServerUnreachable(failure);
  const copy = await keptSong(opts.userId, bandId, songId);
  if (!still()) return false;
  if (copy) {
    openLyrics(practiceDocOf({ ...copy, band_id: copy.band_id ?? bandId }, { offline: true }));
    return true;
  }
  openLyrics({ ...pending, loading: false, failed: offline ? SONG_NOT_ON_PHONE() : SONG_NOT_READ(), retry });
  return false;
}

