import React from 'react';
import { motion } from 'motion/react';
import { cn } from '@/app/components/ui/utils';
import { Tag } from '@/app/components/bw/Screen';
import { BandAvatar } from '@/app/components/bw/BandAvatar';
import { useT } from '@/lib/i18n';

/** A band to pick, on the dark sheets (Select band, Propose rehearsal): the same row in each. */
export const BandRow: React.FC<{
  name: string;
  logoUrl?: string | null;
  initials: string;
  isAdmin: boolean;
  /** Not known: left out. */
  members?: number;
  /** The band open now. Left out where no band is chosen yet. */
  active?: boolean;
  onClick: () => void;
}> = ({ name, logoUrl, initials, isAdmin, members, active, onClick }) => {
  const t = useT();
  return (
    <motion.button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      className={cn(
        'w-full text-left p-4 rounded-[16px] flex items-center gap-3',
        active ? 'bg-sheet-foreground text-sheet' : 'bg-sheet-foreground/[0.08] text-sheet-foreground',
      )}
    >
      <BandAvatar logoUrl={logoUrl} initials={initials} className="w-11 h-11 bw-h3" />
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        {/* E-10: the role in words; no dot that means something else in the hub. */}
        <span className="bw-label-xs">{isAdmin ? t('Admin') : t('Member')}</span>
        <span className="bw-h3 truncate">{name}</span>
        {members != null && (
          <span className={cn('bw-body-sm', !active && 'text-sheet-foreground/70')}>
            {members === 1 ? t('{count} member', { count: members }) : t('{count} members', { count: members })}
          </span>
        )}
      </span>
      {active && (
        <Tag variant="subtle" className="bg-sheet text-sheet-foreground">
          {t('Active')}
        </Tag>
      )}
    </motion.button>
  );
};
