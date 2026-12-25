import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { BandAvatar } from '@/app/components/bw/BandAvatar';
import { Check, ChevronRight, Lock, Music2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { bandInitials } from '@/app/data/bands';
import { useT } from '@/lib/i18n';
import { listOf } from '@/lib/mySongs/lists';
import type { BandWithMembers } from '@/lib/services/bands';
import { allSongs, type RepertoirePlace } from './RepertoirePlaces';

const Row: React.FC<{ on?: boolean; icon: React.ReactNode; title: string; over?: string; under?: string; go?: boolean; onClick: () => void }> = ({ on, icon, title, over, under, go, onClick }) => (
  <li>
    <button
      type="button"
      aria-pressed={go ? undefined : !!on}
      onClick={onClick}
      className={cn(
        'w-full min-h-16 text-left p-4 rounded-[16px] flex items-center gap-3 active:scale-[0.98] transition-transform',
        on ? 'bg-sheet-foreground text-sheet' : 'bg-sheet-foreground/[0.08] text-sheet-foreground',
      )}
    >
      {icon}
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        {over && <span className="bw-label-xs">{over}</span>}
        <span className="bw-h3 truncate">{title}</span>
        {under && <span className={cn('bw-body-sm', !on && 'text-sheet-foreground/70')}>{under}</span>}
      </span>
      {on ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : go ? <ChevronRight className="w-5 h-5 shrink-0 opacity-70" aria-hidden /> : null}
    </button>
  </li>
);
const Round: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center bg-white text-black">{children}</span>
);
const Avatar: React.FC<{ band: BandWithMembers }> = ({ band }) => <BandAvatar logoUrl={band.logo_url} initials={bandInitials(band.name)} className="w-11 h-11 bw-h3" />;

/** Whose songs to look at. The band open in the rest of the app stays as it is, and the sheet says so. */
export const BandPickSheet: React.FC<{ open: boolean; onClose: () => void; places: RepertoirePlace; onPick: (bandId: string | null) => void }> = ({ open, onClose, places, onPick }) => {
  const t = useT();
  const { bands, lists, band, openBand } = places;
  const many = (n: number) => (n === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: n }));
  const known = bands.every((b) => listOf(lists, b.id));
  return (
    <BwSheet open={open} onClose={onClose} overline={t('Repertoire')} title={t('Whose songs')} zIndex={105}>
      <div className="flex flex-col gap-4 pb-2" data-testid="band-pick-sheet">
        <ul className="flex flex-col gap-3">
          {bands.map((b) => {
            const list = listOf(lists, b.id);
            return <Row key={b.id} on={band?.id === b.id} icon={<Avatar band={b} />} over={b.user_role === 'admin' ? t('Admin') : t('Member')} title={b.name} under={list ? many(list.songs.length) : undefined} onClick={() => onPick(b.id)} />;
          })}
          <Row on={band === null} icon={<Round><Music2 className="w-5 h-5" /></Round>} title={t('All my bands')} under={known ? many(allSongs(lists, bands).length) : undefined} onClick={() => onPick(null)} />
        </ul>
        {openBand && <p className="bw-body-sm text-sheet-foreground/70">{t('Only here: the rest of the app stays on {band}.', { band: openBand.name })}</p>}
      </div>
    </BwSheet>
  );
};

/** "All my bands" shown: a new song or setlist goes to one of them, or to My songs. */
export const WhereSheet: React.FC<{ open: boolean; what: 'song' | 'setlist'; onClose: () => void; places: RepertoirePlace; onPick: (bandId: string | null) => void }> = ({ open, what, onClose, places, onPick }) => {
  const t = useT();
  // Setlists are written by admins only (migration 074).
  const bands = what === 'song' ? places.bands : places.bands.filter((b) => b.user_role === 'admin');
  return (
    <BwSheet open={open} onClose={onClose} overline={what === 'song' ? t('Add song') : t('New setlist')} title={t('Where does it go?')} zIndex={105}>
      <ul className="flex flex-col gap-3 pb-2" data-testid="where-sheet">
        {bands.map((b) => (
          <Row key={b.id} go icon={<Avatar band={b} />} title={b.name} under={b.user_role === 'admin' ? t('The whole band sees it') : t('The admin decides')} onClick={() => onPick(b.id)} />
        ))}
        <Row go icon={<Round><Lock className="w-5 h-5" /></Round>} title={t('My songs')} under={t('Only you see it')} onClick={() => onPick(null)} />
      </ul>
    </BwSheet>
  );
};
