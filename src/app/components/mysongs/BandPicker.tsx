import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { BandAvatar } from '@/app/components/bw/BandAvatar';
import { ChevronRight, Lock } from '@/app/components/icons';
import { bandInitials } from '@/app/data/bands';
import { useT } from '@/lib/i18n';
import type { BandWithMembers } from '@/lib/services/bands';
import type { Place, RepertoirePlace } from './RepertoirePlaces';

const Row: React.FC<{ icon: React.ReactNode; title: string; under: string; onClick: () => void }> = ({ icon, title, under, onClick }) => (
  <li>
    <button type="button" onClick={onClick} className="w-full min-h-16 text-left p-4 rounded-[16px] flex items-center gap-3 active:scale-[0.98] transition-transform bg-sheet-foreground/[0.08] text-sheet-foreground">
      {icon}
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-h3 truncate">{title}</span>
        <span className="bw-body-sm text-sheet-foreground/70">{under}</span>
      </span>
      <ChevronRight className="w-5 h-5 shrink-0 opacity-70" aria-hidden />
    </button>
  </li>
);
const Round: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center bg-white text-black">{children}</span>
);
const Avatar: React.FC<{ band: BandWithMembers }> = ({ band }) => <BandAvatar logoUrl={band.logo_url} initials={bandInitials(band.name)} className="w-11 h-11 bw-h3" />;

/** Whose songs, first under the title: all of them, mine, or one band's. It scrolls sideways, the one shown always in sight. */
export const PlaceChips: React.FC<{ places: RepertoirePlace; onPick: (place: Place, bandId?: string) => void; className?: string }> = ({ places, onPick, className }) => {
  const t = useT();
  const { bands, band, place, canAll } = places;
  const here = place === 'band' ? band!.id : place;
  return (
    <SegmentedTabs
      variant="chips"
      label={t('Whose songs')}
      className={className}
      value={here}
      onChange={(to) => to !== here && (to === 'all' || to === 'mine' ? onPick(to) : onPick('band', to))}
      tabs={[...(canAll ? [{ value: 'all', label: t('All') }] : []), { value: 'mine', label: t('My songs') }, ...bands.map((b) => ({ value: b.id, label: b.name }))]}
    />
  );
};

/** "All" shown: a new song or setlist goes to one of them, or to My songs. */
export const WhereSheet: React.FC<{ open: boolean; what: 'song' | 'setlist'; onClose: () => void; places: RepertoirePlace; onPick: (bandId: string | null) => void }> = ({ open, what, onClose, places, onPick }) => {
  const t = useT();
  // Setlists are written by admins only (migration 074).
  const bands = what === 'song' ? places.bands : places.bands.filter((b) => b.user_role === 'admin');
  return (
    <BwSheet open={open} onClose={onClose} overline={what === 'song' ? t('Add song') : t('New setlist')} title={t('Where does it go?')} zIndex={105}>
      <ul className="flex flex-col gap-3 pb-2" data-testid="where-sheet">
        {bands.map((b) => (
          <Row key={b.id} icon={<Avatar band={b} />} title={b.name} under={b.user_role === 'admin' ? t('The whole band sees it') : t('The admin decides')} onClick={() => onPick(b.id)} />
        ))}
        <Row icon={<Round><Lock className="w-5 h-5" /></Round>} title={t('My songs')} under={t('Only you see it')} onClick={() => onPick(null)} />
      </ul>
    </BwSheet>
  );
};
