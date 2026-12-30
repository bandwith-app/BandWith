import React from 'react';
import { useLiveV2 } from '@/lib/liveV2';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { CatalogSuggestions, useCatalogSearch } from '../CatalogSuggestions';
import { AddSongSheet, type KeptHow, type ManyInfo } from '../QuickAddSong';
import { useT } from '@/lib/i18n';
import type { CatalogSong } from '@/lib/songCatalog';
import { NoAdmins } from '@/app/components/bw/SaveStatus';
import { SongBandScope, useBandOf } from '@/lib/songBand';
import { songTwin } from '@/lib/songPage/twin';
import type { Song } from '@/lib/services/songs';
import { EditorScreen } from './EditorScreen';
import { EditorNote } from './parts';
import { onlyTrack } from './offline';
import { useSongAdd } from './useSongAdd';

type TwinSong = Pick<Song, 'id' | 'title' | 'artist'> & { band_id?: string };

export interface SongAddPageProps {
  open: boolean;
  onClose: () => void;
  /** Where the song goes: a band, or the musician's own space. Never taken from the band open in the app. */
  bandId: string;
  /** The musician's own space (My songs): "Only you", and the band is never named. */
  mine?: boolean;
  /** The page sits in the hub's detail pane rather than over the screen. */
  pane: boolean;
  /** The songs already there ("The band already has …"); one of another band doesn't count. */
  songs: readonly TwinSong[];
  /** To the song the band has already. */
  onOpenSong?: (song: TwinSong) => void;
  /** The list's search: the title starts from it. */
  initialTitle?: string;
  /** The button that opened it, as written on it (default "Add song"). */
  backBy?: string;
  onSaved: (song: Song) => void;
  onKept: (song: Song, how: KeptHow) => void;
  /** Several songs from iReal Pro, added together. */
  onSavedMany?: (songs: Song[], info: ManyInfo) => void;
  zIndex?: number;
}

/** Add song: the editor's own screen, empty. The title is enough. */
export const SongAddPage: React.FC<SongAddPageProps> = (props) => {
  const t = useT();
  const { open, pane, zIndex = 72 } = props;
  const band = useBandOf(props.bandId, true, props.mine);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="add"
          initial={pane ? { x: '100%' } : { opacity: 0, y: 24 }}
          animate={pane ? { x: 0 } : { opacity: 1, y: 0 }}
          exit={pane ? { x: '100%' } : { opacity: 0, y: 24 }}
          transition={pane ? { type: 'tween', duration: 0.3, ease: 'easeOut' } : { type: 'spring', damping: 32, stiffness: 340 }}
          className="bw-pane-detail bw-song-page fixed inset-0 bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y', zIndex }}
          role="dialog"
          aria-label={t('Add song', { context: 'title' })}
          data-testid="song-add-page"
        >
          <SongBandScope band={band}>
            <NoAdmins.Provider value={!!props.mine}>
              <AddBody {...props} />
            </NoAdmins.Provider>
          </SongBandScope>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

const AddBody: React.FC<SongAddPageProps> = ({ onClose, bandId, pane, songs, onOpenSong, initialTitle = '', backBy, onSaved, onKept, onSavedMany, zIndex = 72 }) => {
  const t = useT();
  const [many, setMany] = React.useState(false);
  const [typed, setTyped] = React.useState<'title' | 'artist' | null>(null);
  // The twin is known only once there is a title, which the hook below holds: read back from it.
  const [named, setNamed] = React.useState({ title: initialTitle, artist: '' });
  const twin = React.useMemo(() => songTwin(songs.filter((s) => !s.band_id || s.band_id === bandId), named.title, named.artist), [songs, named, bandId]);
  const liveV2 = useLiveV2(bandId);
  const { edit, leaveForTwin, duplicateOf, noSignal, picked, setPicked } = useSongAdd({ bandId, initialTitle, backBy, onClose, duplicate: !!twin, onSaved, onKept });
  const { title, artist } = edit.draft;
  if (named.title !== title || named.artist !== artist) setNamed({ title, artist });

  const query = typed === 'artist' ? artist : typed === 'title' ? title : '';
  const matches = useCatalogSearch(query, !!typed);
  const suggestions = picked && picked.title === title && picked.artist === artist ? [] : matches;
  const pick = (c: CatalogSong) => {
    edit.setDraft((d) => ({
      ...d,
      title: c.title,
      artist: c.artist,
      durationSeconds: d.durationSeconds || c.duration_seconds || 0,
      genres: d.genres.length || !c.genre ? d.genres : [c.genre],
    }));
    setPicked(c);
    setTyped(null);
  };
  const list = <CatalogSuggestions songs={suggestions} onPick={pick} className="-mt-2" />;
  return (
    <>
      <EditorScreen
        edit={edit}
        pane={pane}
        onClose={onClose}
        liveV2={liveV2}
        isNew={{
          twin: twin
            ? { title: twin.title, artist: twin.artist, ...(onOpenSong ? { open: () => leaveForTwin(() => onOpenSong(twin)) } : {}) }
            : duplicateOf
              ? { title: duplicateOf }
              : null,
          onTyped: setTyped,
          afterTitle: typed === 'title' ? list : null,
          afterArtist: typed === 'artist' ? list : null,
          autoFocus: !initialTitle.trim(),
          ...(onSavedMany ? { onMany: () => setMany(true) } : {}),
        }}
        notice={noSignal ? <EditorNote>{onlyTrack(edit.draft) ? t('The backing track needs a connection. Everything else can be saved now.') : t('A new file needs a connection. Everything else can be saved now.')}</EditorNote> : null}
      />
      {onSavedMany && (
        <AddSongSheet
          open={many}
          only="ireal"
          onClose={() => setMany(false)}
          bandId={bandId}
          isAdmin
          initialTitle={title}
          zIndex={zIndex + 40}
          onSaved={onSaved}
          onKept={(song, how) => onKept(song, how ?? {})}
          onSavedMany={(added, info) => {
            setMany(false);
            onSavedMany(added, info);
          }}
        />
      )}
    </>
  );
};
