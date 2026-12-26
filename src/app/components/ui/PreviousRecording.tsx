import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useOptionalBand } from '@/lib/BandContext';
import { useT } from '@/lib/i18n';
import type { PreviousWhy } from '@/lib/previousRecording';
import { openSongAt } from '@/lib/songEdit';

/** `held`: it is ready, but it isn't started with the band's count (its bars are the old ones); by hand only. */
export const previousRecordingText = (why: PreviousWhy, t: ReturnType<typeof useT>, held = false) =>
  `${held ? t('Only the previous recording is here: it doesn’t start with the count.') : t('Playing the previous recording.')} ${
    why === 'offline' ? t('The new one isn’t on this device yet.') : why === 'slow' ? t('The new one isn’t loading.') : t('The new one can’t be opened.')
  }`;

/**
 * The song's previous recording plays, not the new one: said wherever its player is, with the reason.
 * A new one that can't be opened stays so until its file is changed: whoever can edit the song goes there from here.
 */
export const PreviousRecording: React.FC<{ why: PreviousWhy | null | undefined; song: { id: string; bandId?: string | null } | null; className?: string }> = ({ why, song, className }) => {
  const t = useT();
  const places = useOptionalBand();
  if (!why) return null;
  // The song's own band, which may not be the open one; My songs' place only counts as open on its pages.
  const own = song?.bandId ? places?.bands?.find((b) => b.id === song.bandId) : undefined;
  const edits = own ? own.user_role === 'admin' : !!song?.bandId && places?.selectedBand?.id === song.bandId && places.isAdmin;
  return (
    <div data-previous-recording className={cn('flex flex-wrap items-center gap-x-4', className)}>
      <p role="status" className="bw-body-sm flex-[1_1_12rem] min-w-0 py-1">
        {previousRecordingText(why, t)}
      </p>
      {why === 'refused' && edits && (
        <button type="button" onClick={() => openSongAt({ id: song!.id, bandId: song!.bandId, step: 'recording' })} className="min-h-11 bw-label-sm underline underline-offset-4">
          {t('Change the recording')}
        </button>
      )}
    </div>
  );
};
