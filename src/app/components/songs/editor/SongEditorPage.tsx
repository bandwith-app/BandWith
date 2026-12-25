import React from 'react';
import { useT } from '@/lib/i18n';
import type { SongEditorProps } from '../SongEditor';
import { SongBand } from '../SongBand';
import { useSongEdit } from '../useSongEdit';
import { EditorScreen } from './EditorScreen';

export type SongEditorPageProps = SongEditorProps & {
  /** A private song (My songs): "Only you", and the band is never named. */
  mine?: boolean;
};

/** The new editor of a stored song (flag `song_page_v2`), in the song's own page and with the song's own band. */
export const SongEditorPage: React.FC<SongEditorPageProps> = ({ mine = false, ...props }) => (
  <SongBand bandId={props.song.band_id} mine={mine}>
    <Body {...props} mine={mine} />
  </SongBand>
);

const Body: React.FC<SongEditorPageProps> = ({ song, pane, step, stepRev, onDone, onSaved, onSetStatus, liveV2, mine }) => {
  const t = useT();
  const edit = useSongEdit({ song, onDone, onSaved, onSetStatus, savedText: mine ? t('Saved') : t('Saved for the band'), keeps: true });
  return <EditorScreen edit={edit} pane={pane} step={step} stepRev={stepRev} onClose={onDone} onSaved={onSaved} liveV2={liveV2} />;
};
