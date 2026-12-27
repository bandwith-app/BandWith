import React from 'react';
import { Check } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import type { Song } from '@/lib/services/songs';
import { SongBandScope, useBandOf } from '@/lib/songBand';
import { changedFields, type SongDraft } from '@/lib/songDraft';
import { useDraftTools, type SongEdit } from '../useSongEdit';
import { EditorScreen } from './EditorScreen';
import type { Suggesting } from './suggesting';

export interface SongReviewPageProps {
  /** The band's song as it is now. */
  song: Song;
  /** Who suggested it. */
  author: string;
  /** The suggestion over the song, as the editor opened on it. */
  start: SongDraft;
  draft: SongDraft;
  onDraft: React.Dispatch<React.SetStateAction<SongDraft>>;
  busy: boolean;
  error: string | null;
  onAccept: () => Promise<void>;
  /** Something is written after a refusal: it isn't said any more. */
  onRetried: () => void;
  /** Closed by hand: whoever opened it asks about the changes. */
  onClose: () => void;
}

/** "Accept with changes" (song_page_v2): what a member suggested, in the editor, before it is the band's. */
export const SongReviewPage: React.FC<SongReviewPageProps> = (props) => (
  <SongBandScope band={useBandOf(props.song.band_id, true)}>
    <Body {...props} />
  </SongBandScope>
);

const Body: React.FC<SongReviewPageProps> = ({ song, author, start, draft, onDraft, busy, error, onAccept, onRetried, onClose }) => {
  const t = useT();
  const tools = useDraftTools(draft, onDraft, song.band_id);
  const run = async () => {
    await onAccept();
    return true;
  };
  const edit: SongEdit = {
    ...tools,
    userId: undefined,
    loaded: song,
    storedLyrics: song.lyrics ?? null,
    setLoaded: () => {},
    draft,
    setDraft: onDraft,
    changed: changedFields(song, draft),
    // As it was suggested is a yes too.
    dirty: true,
    keptBack: null,
    discard: () => onDraft(start),
    persist: { state: busy ? { status: 'saving' } : error ? { status: 'error', message: error } : { status: 'idle' }, saving: busy, error, refused: false, unsettled: false, fail: () => {}, run, retry: run, reset: onRetried },
    guard: { leave: (go) => go(), sheet: <></>, asking: false },
    leave: () => !busy && onClose(),
    conflictSheet: <></>,
    tooLong: false,
    tooLongText: '',
    beforeAnalysis: null,
    setBeforeAnalysis: () => {},
    timesFor: { bpm: draft.bpm, lyrics: draft.lyrics, durationSeconds: null, timed: true, cut: true },
  };
  const suggest: Suggesting = {
    under: t('Suggested by {name}', { name: author }),
    act: { label: t('Accept with these changes'), short: t('Accept'), icon: <Check className="w-4 h-4" /> },
    added: t('Added. Not accepted yet'),
    hasChart: !!song.chord_chart || !!start.chart,
    behind: false,
  };
  const chartOnly = !!start.chart && start.lyrics === (song.lyrics ?? '');
  return <EditorScreen edit={edit} suggest={suggest} pane={false} step={chartOnly ? 'structure' : 'lyrics'} onClose={onClose} liveV2={false} />;
};
