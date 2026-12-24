import { deviceAccount } from '../deviceAccount';
import { t } from '../i18n';
import { draftChanges, draftOf, asEdited, type SongDraft } from '../songDraft';
import { saveSongEdit, songEditChanges, type SongEditPatch, type SongEditResult } from '../songEdit';
import type { Song } from '../services/songs';
import { isKeepable } from './keptActions';
import { readRepertoire } from './repertoire';
import { saveSongEditOrQueue, waitingSongEdit } from './repertoireQueue';
import { withSongEdit } from './songEditReplay';

export type SongEditKept = SongEditResult & { waits?: 'queued' | 'timedOut' };

/** What the editor keeps for later covers these columns (a song file, a tempo map: those need a connection). */
const coverable = (song: Song, changes: object, draft: SongDraft): boolean => {
  const covered = draftChanges(song, draft, t('Chords')) as Record<string, unknown>;
  return Object.keys(changes).every((k) => k in covered);
};

/**
 * saveSongEdit, kept on this device when there is no signal or no answer (case 19), like a change
 * from the song's own editor: sent by itself later, field by field, and never over someone else's.
 */
export async function saveSongEditKept(song: Song, patch: SongEditPatch): Promise<SongEditKept> {
  const loaded = asEdited(song);
  const changes = songEditChanges(loaded, patch);
  if (Object.keys(changes).length === 0) return { saved: song };
  const wanted = { ...loaded, ...(changes as Partial<Song>) } as Song;
  const draft = draftOf(wanted);
  if (!coverable(loaded, changes, draft)) return saveSongEdit(song, patch);
  try {
    const sent = await saveSongEditOrQueue<SongEditResult>({
      loaded,
      draft,
      owner: deviceAccount() ?? undefined,
      chordsLabel: t('Chords'),
      send: async () => {
        const res = await saveSongEdit(song, patch);
        if (res.error && isKeepable(res.error)) throw res.error;
        return res;
      },
    });
    return 'queued' in sent ? { saved: { ...song, ...(changes as Partial<Song>) } as Song, waits: sent.timedOut ? 'timedOut' : 'queued' } : sent.sent;
  } catch (error) {
    return { error: error as Error };
  }
}

/** The song as this device kept it (with what waits to be sent): to edit its chords with no signal. */
export async function keptSongCopy(songId: string, bandId: string | null | undefined): Promise<{ song: Song; savedAt: number } | null> {
  const me = deviceAccount();
  const kept = me && bandId ? await readRepertoire(me, bandId) : null;
  const song = kept?.songs.find((s) => s.id === songId);
  return kept && song ? { song, savedAt: kept.savedAt } : null;
}

export async function withWaitingEdit(song: Song): Promise<Song> {
  const waits = await waitingSongEdit(song.id);
  return waits ? withSongEdit(song, waits) : song;
}

