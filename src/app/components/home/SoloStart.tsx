/**
 * Home of a person with no band and no dates yet (2.0): what there is for them today, above their own
 * calendar. With the first date the question goes and the ways stay, under the dates (SoloWays).
 */
import React from 'react';
import { CalendarPlus, Link, Music, Plus } from '@/app/components/icons';
import { HubGroup, HubRow } from '@/app/components/band/hub/HubGroup';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';

interface SoloWaysProps {
  /** The musician's own songs, where the app has them. */
  onOpenMySongs?: () => void;
  onJoinBand: () => void;
  onCreateBand: () => void;
}

const MySongsRow: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const t = useT();
  return <HubRow icon={<Music />} title={t('My songs')} line={t('Yours only, in every band you play in')} onClick={onClick} />;
};
const BandRows: React.FC<Pick<SoloWaysProps, 'onJoinBand' | 'onCreateBand'>> = ({ onJoinBand, onCreateBand }) => {
  const t = useT();
  return (
    <>
      <HubRow icon={<Link />} title={t('Join a band')} line={t('With the code or the link they sent you')} onClick={onJoinBand} />
      <HubRow icon={<Plus />} title={t('Create a band')} line={t('Songs, gigs and people in one place')} onClick={onCreateBand} />
    </>
  );
};

export const SoloStart: React.FC<SoloWaysProps & {
  /** A date of their own: a gig that only they see. */
  onAddDate: () => void;
}> = ({ onOpenMySongs, onAddDate, ...ways }) => {
  const t = useT();
  return (
    <HubGroup title={t('Start here')} testId="solo-start">
      {/* One thing first: the date. The other ways are quiet rows under it. */}
      <li className="flex flex-col gap-4 p-4 pt-5">
        <span className="flex flex-col gap-2">
          <span className="bw-h2 text-foreground">{t('When do you play next?')}</span>
          <span className="bw-label-sm text-muted-foreground">{t('A gig only you see')}</span>
        </span>
        <PillButton variant="primary" icon={<CalendarPlus className="w-5 h-5" />} onClick={onAddDate}>
          {t('Add your first date')}
        </PillButton>
      </li>
      {onOpenMySongs && <MySongsRow onClick={onOpenMySongs} />}
      <BandRows {...ways} />
    </HubGroup>
  );
};

/** With dates of their own, those come first: the same ways under them, grouped as on the Band page. */
export const SoloWays: React.FC<SoloWaysProps> = ({ onOpenMySongs, ...ways }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-8" data-testid="solo-ways">
      {onOpenMySongs && <HubGroup title={t('Only you')}><MySongsRow onClick={onOpenMySongs} /></HubGroup>}
      <HubGroup title={t('Playing in a band too?')}><BandRows {...ways} /></HubGroup>
    </div>
  );
};
