import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { BandAvatar } from '@/app/components/bw/BandAvatar';
import { Check, ChevronDown, ChevronRight, ListMusic, Lock } from '@/app/components/icons';
import { bandInitials } from '@/app/data/bands';
import { useT } from '@/lib/i18n';
import type { BandWithMembers } from '@/lib/services/bands';
import type { Place, RepertoirePlace } from './RepertoirePlaces';

const Row: React.FC<{ icon: React.ReactNode; title: string; under?: string; /** The one shown now. */ on?: boolean; onClick: () => void }> = ({ icon, title, under, on, onClick }) => (
  <li>
    <button type="button" aria-current={on ? 'true' : undefined} onClick={onClick} className="w-full min-h-16 text-left p-4 rounded-[16px] flex items-center gap-3 active:scale-[0.98] transition-transform bg-card text-foreground">
      {icon}
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="bw-h3 [overflow-wrap:anywhere]">{title}</span>
        {under && <span className="bw-body-sm text-muted-foreground">{under}</span>}
      </span>
      {on ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0 opacity-70" aria-hidden />}
    </button>
  </li>
);
const Round: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center bg-foreground text-background">{children}</span>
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

/**
 * Two columns: the same choice as one button in Back's row (HubLayout's `place`), where the other pages have the
 * band's name: chips there cost a row of the list. The name is whole, on more lines when it is long.
 */
export const PlaceButton: React.FC<{ places: RepertoirePlace; onPick: (place: Place, bandId?: string) => void }> = ({ places, onPick }) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const { bands, band, place, canAll } = places;
  const here = place === 'band' ? band!.id : place;
  const ways: { id: string; name: string; icon: React.ReactNode; band?: string }[] = [
    ...(canAll ? [{ id: 'all', name: t('All'), icon: <Round><ListMusic className="w-5 h-5" /></Round> }] : []),
    { id: 'mine', name: t('My songs'), icon: <Round><Lock className="w-5 h-5" /></Round> },
    ...bands.map((b) => ({ id: b.id, name: b.name, icon: <Avatar band={b} />, band: b.id })),
  ];
  const now = ways.find((w) => w.id === here)?.name ?? '';
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t('Whose songs')}, ${now}`}
        data-testid="place-button"
        onClick={() => setOpen(true)}
        className="min-h-11 max-w-full min-w-0 px-4 py-1.5 rounded-full border-[1.5px] border-foreground inline-flex items-center gap-2 bw-label-sm text-left active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{now}</span>
        <ChevronDown className="w-4 h-4 shrink-0" aria-hidden />
      </button>
      <BwSheet open={open} onClose={() => setOpen(false)} title={t('Whose songs')} tone="light" zIndex={105}>
        <ul className="flex flex-col gap-3 pb-2" data-testid="place-sheet">
          {ways.map((w) => (
            <Row
              key={w.id}
              icon={w.icon}
              title={w.name}
              on={w.id === here}
              onClick={() => {
                setOpen(false);
                if (w.id === here) return;
                if (w.band) onPick('band', w.band);
                else onPick(w.id as Place);
              }}
            />
          ))}
        </ul>
      </BwSheet>
    </>
  );
};

/** "All" shown: a new song or setlist goes to one of them, or to My songs. */
export const WhereSheet: React.FC<{ open: boolean; what: 'song' | 'setlist'; onClose: () => void; places: RepertoirePlace; onPick: (bandId: string | null) => void }> = ({ open, what, onClose, places, onPick }) => {
  const t = useT();
  // Setlists are written by admins only (migration 074).
  const bands = what === 'song' ? places.bands : places.bands.filter((b) => b.user_role === 'admin');
  return (
    <BwSheet open={open} onClose={onClose} overline={what === 'song' ? t('Add song') : t('New setlist')} title={t('Where does it go?')} tone="light" zIndex={105}>
      <ul className="flex flex-col gap-3 pb-2" data-testid="where-sheet">
        {bands.map((b) => (
          <Row key={b.id} icon={<Avatar band={b} />} title={b.name} under={b.user_role === 'admin' ? t('The whole band sees it') : t('The admin decides')} onClick={() => onPick(b.id)} />
        ))}
        <Row icon={<Round><Lock className="w-5 h-5" /></Round>} title={t('My songs')} under={t('Only you see it')} onClick={() => onPick(null)} />
      </ul>
    </BwSheet>
  );
};
