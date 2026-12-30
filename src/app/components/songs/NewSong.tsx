import React from 'react';
import { AddSongSheet } from './QuickAddSong';
import { SongAddPage } from './editor/SongAddPage';
import { useHubShell } from '@/app/components/bw/HubLayout';
import { showAppToast } from '@/lib/appToast';
import { useSystemBack } from '@/lib/backStack';
import { useT } from '@/lib/i18n';
import { getSongs, type Song } from '@/lib/services/songs';
import { SONG_SAVED } from '@/lib/songEdit';
import { useSongPageV2 } from '@/lib/songPageV2';
import { runGuarded } from '@/lib/unsavedGuard';

export interface NewSongTarget {
  /** Where the song goes: the band on screen, or my own space. */
  bandId: string;
  /** My songs, for a musician with no band. */
  mine: boolean;
  isAdmin: boolean;
}

/**
 * "New song" from the + menu and Home: Repertoire's own Add song (a member's "Suggest a song"), drawn over the
 * page the person is on, in the right half where there are two, so Save, the X and Back all leave them there.
 */
export const NewSong: React.FC<{ /** Kept while it closes, for its way out. */ target: NewSongTarget; open: boolean; onClose: () => void }> = ({ target, open, onClose }) => {
  const t = useT();
  const { bandId, mine, isAdmin } = target;
  const onPage = useSongPageV2() && (isAdmin || mine);
  const pane = !!useHubShell();
  const [songs, setSongs] = React.useState<Song[]>([]);
  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    // For "the band has it already"; with no signal the page simply doesn't say it.
    void getSongs(bandId).then(({ data }) => alive && data && setSongs(data), () => {});
    return () => {
      alive = false;
    };
  }, [bandId, open]);
  // The page is no sheet: Back is heard here (it asks about what was typed, as its X does).
  useSystemBack(open && onPage, () => {
    runGuarded(onClose);
    return true;
  });
  const suggests = !isAdmin && !mine;
  // The button the person used, on the + menu and on Home.
  const opener = suggests ? t('Suggest a song') : t('New song');
  const added = (song: Song) => {
    // Repertoire, when it is the page beneath, reads its list again.
    window.dispatchEvent(new CustomEvent(SONG_SAVED, { detail: { id: song.id } }));
    const title = song.title;
    showAppToast(mine ? t('“{title}” is in My songs.', { title }) : suggests ? t('“{title}” was sent to the band’s admins.', { title }) : t('“{title}” is in the repertoire.', { title }), 'success');
    onClose();
  };
  if (onPage) {
    return <SongAddPage open={open} onClose={onClose} bandId={bandId} mine={mine} pane={pane} songs={songs} backBy={opener} onSaved={added} onKept={(song, how) => (how.queued ? onClose() : added(song))} onSavedMany={() => onClose()} zIndex={102} />;
  }
  // A suggestion says its own "sent": nothing is added to the repertoire.
  // Kept on the phone, the sheet says so itself; saved after it was closed, it says that too.
  return <AddSongSheet open={open} onClose={onClose} bandId={bandId} isAdmin={!suggests} backBy={opener} onSaved={added} onKept={() => window.dispatchEvent(new Event(SONG_SAVED))} zIndex={110} />;
};
