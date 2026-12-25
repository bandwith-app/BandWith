import React from 'react';
import { useT } from '@/lib/i18n';
import type { SongEditorProps } from '../SongEditor';
import { useSongEdit } from '../useSongEdit';
import { EditorScreen } from './EditorScreen';

/** The new editor of a song the band has (flag `song_page_v2`), in the song's own page. */
export const SongEditorPage: React.FC<SongEditorProps> = ({ song, pane, step, stepRev, onDone, onSaved, onSetStatus, liveV2 }) => {
  const t = useT();
  const edit = useSongEdit({ song, onDone, onSaved, onSetStatus, savedText: t('Saved for the band'), keeps: true });
  return <EditorScreen edit={edit} pane={pane} step={step} stepRev={stepRev} onClose={onDone} onSaved={onSaved} liveV2={liveV2} />;
};
