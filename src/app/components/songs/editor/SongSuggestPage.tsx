import React from 'react';
import type { Song } from '@/lib/services/songs';
import { SongBandScope, useBandOf } from '@/lib/songBand';
import type { SongStep } from '@/lib/songEdit';
import { EditorScreen } from './EditorScreen';
import { useSongSuggest } from './useSongSuggest';

export interface SongSuggestPageProps {
  /** The band's song as it is now. */
  song: Song;
  pane: boolean;
  step?: SongStep | null;
  stepRev?: number;
  onDone: () => void;
}

/** "Suggest a change" (song_page_v2): the editor an admin has, and what is written goes to the admins. */
export const SongSuggestPage: React.FC<SongSuggestPageProps> = (props) => (
  <SongBandScope band={useBandOf(props.song.band_id, false)}>
    <Body {...props} />
  </SongBandScope>
);

const Body: React.FC<SongSuggestPageProps> = ({ song, pane, step, stepRev, onDone }) => {
  const { edit, suggest } = useSongSuggest({ song, onDone });
  return <EditorScreen edit={edit} suggest={suggest} pane={pane} step={step} stepRev={stepRev} onClose={onDone} liveV2={false} />;
};
