import React, { useMemo } from 'react';
import { ListRow } from '@/app/components/bw/Screen';
import { StickyNote } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useBandFlag } from '@/lib/flags';
import { splitHidden, toPractise } from '@/lib/toPractise';
import { openToPractise } from '@/lib/toPractisePage';
import { useBandNotes } from '@/app/components/event/useBandNotes';

/**
 * Repertoire (plan live v2 Q4): a way into To practise, also for the songs I
 * hid from Home. Nothing while there's nothing to practise.
 */
export const ToPractiseRow: React.FC<{ bandId: string | null | undefined; userId: string | null | undefined }> = ({ bandId, userId }) => {
  const t = useT();
  const on = useBandFlag(bandId ?? null, 'rehearsal_notes');
  const { notes, hidden } = useBandNotes(bandId, userId, on);
  const lists = useMemo(() => splitHidden(toPractise(notes, userId), hidden), [notes, userId, hidden]);
  if (!on || !bandId || (lists.home.length === 0 && lists.hidden.length === 0)) return null;
  const songs = lists.home.length === 1 ? t('1 song from rehearsals') : t('{count} songs from rehearsals', { count: lists.home.length });
  return (
    <ListRow
      icon={<StickyNote />}
      title={t('To practise')}
      subtitle={lists.hidden.length ? `${songs} · ${t('{count} hidden', { count: lists.hidden.length })}` : songs}
      onClick={() => openToPractise(lists.home.length ? 'home' : 'hidden', bandId)}
    />
  );
};
