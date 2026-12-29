/**
 * The next step of a new song with words and no backing track, in one quiet line on its page (walk 8). For who can
 * edit it; gone once a track is there, or when somebody says no.
 */
import React from 'react';
import { X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { useT } from '@/lib/i18n';
import { doneFollowHint, wantsFollowHint } from '@/lib/songNextStep';
import type { Song } from '@/lib/services/songs';

export const FollowHint = ({ song, canEdit, onAdd }: { song: Song; canEdit: boolean; onAdd: () => void }) => {
  const t = useT();
  const [wanted, setWanted] = React.useState(() => wantsFollowHint(song.id));
  const done = !!(song.backing_track && song.audio_url);
  React.useEffect(() => {
    if (wanted && done) doneFollowHint(song.id);
  }, [wanted, done, song.id]);
  if (!wanted || done || !canEdit || !song.lyrics?.trim()) return null;
  return (
    <div data-follow-hint className="flex items-center gap-2">
      <button type="button" onClick={onAdd} className="flex-1 min-w-0 min-h-12 text-left bw-body-md text-muted-foreground underline underline-offset-4">
        {t('To make the words follow, add a backing track.')}
      </button>
      <IconButton
        label={t('Dismiss')}
        icon={<X />}
        onClick={() => {
          doneFollowHint(song.id);
          setWanted(false);
        }}
      />
    </div>
  );
};
