import React, { useMemo } from 'react';
import { ListRow } from '@/app/components/bw/Screen';
import { ChevronRight, StickyNote } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { useBandFlag } from '@/lib/flags';
import { splitHidden, toPractise } from '@/lib/toPractise';
import { openToPractise } from '@/lib/toPractisePage';
import { isAsk } from '@/lib/rehearsalNotes';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import { NewBadge, useNewBadge } from '@/app/components/onboarding/NewBadge';

/**
 * Repertoire (plan live v2 Q4): a way into To practice, also for the songs I
 * hid from Home. Nothing while there's nothing to practise.
 */
export const ToPractiseRow: React.FC<{ bandId: string | null | undefined; userId: string | null | undefined }> = ({ bandId, userId }) => {
  const t = useT();
  const on = useBandFlag(bandId ?? null, 'rehearsal_notes');
  const { notes, hidden } = useBandNotes(bandId, userId, on);
  const lists = useMemo(() => splitHidden(toPractise(notes, userId), hidden), [notes, userId, hidden]);
  // What's new (Part N): "New" until the To practice page is opened.
  const badge = useNewBadge('to-practise');
  if (!on || !bandId || (lists.home.length === 0 && lists.hidden.length === 0)) return null;
  const n = lists.home.length;
  // Nothing here now: the hidden ones say what they are.
  const askedFor = (n ? lists.home : lists.hidden).some((g) => g.notes.some(isAsk));
  const songs = askedFor ? (n === 1 ? t('1 song') : t('{count} songs', { count: n })) : n === 1 ? t('1 song from rehearsals') : t('{count} songs from rehearsals', { count: n });
  return (
    <ListRow
      icon={<StickyNote />}
      title={t('To practice')}
      subtitle={[n || !askedFor ? songs : null, lists.hidden.length ? t('{count} hidden', { count: lists.hidden.length }) : null].filter(Boolean).join(' · ')}
      trailing={badge.shown ? (<><NewBadge /><ChevronRight className="w-5 h-5 shrink-0" aria-hidden /></>) : undefined}
      onClick={() => {
        badge.seen();
        openToPractise(lists.home.length ? 'home' : 'hidden', bandId);
      }}
    />
  );
};
