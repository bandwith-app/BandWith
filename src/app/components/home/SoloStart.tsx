/**
 * Home of a person with no band and no dates yet (2.0): what there is for them today, above their own
 * calendar. It goes with the first date; the same ways stay on the Band page.
 */
import React from 'react';
import { CalendarPlus, Link, Music, Plus } from '@/app/components/icons';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { useT } from '@/lib/i18n';

export const SoloStart: React.FC<{
  /** The musician's own songs, where the app has them. */
  onOpenMySongs?: () => void;
  /** A date of their own: a gig that only they see. */
  onAddDate: () => void;
  onJoinBand: () => void;
  onCreateBand: () => void;
}> = ({ onOpenMySongs, onAddDate, onJoinBand, onCreateBand }) => {
  const t = useT();
  return (
    <HubGroup title={t('Start here')} testId="solo-start">
      <HubRow icon={<CalendarPlus />} title={t('Add your first date')} line={t('A gig only you see')} onClick={onAddDate} />
      {onOpenMySongs && <HubRow icon={<Music />} title={t('My songs')} line={t('Yours only, in every band you play in')} onClick={onOpenMySongs} />}
      <HubRow icon={<Link />} title={t('Join a band')} line={t('With the code or the link they sent you')} onClick={onJoinBand} />
      <HubRow icon={<Plus />} title={t('Create a band')} line={t('Songs, gigs and people in one place')} onClick={onCreateBand} />
    </HubGroup>
  );
};
