import React from 'react';
import { motion } from 'motion/react';
import { Sparkles } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from './utils';
import { presets } from '@/styles/motion';
import { useT } from '@/lib/i18n';

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  /**
   * Part U (U1.7): the screen's primary action, so an empty screen says what
   * to do next ("Add song", "Invite member") instead of only that it's empty.
   */
  action?: { label: React.ReactNode; onClick: () => void; icon?: React.ReactNode };
  /** `line`: one calm line, no circle (Home "You're all caught up"). */
  variant?: 'block' | 'line';
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, description, icon, action, variant = 'block', className }) => {
  const t = useT();
  if (variant === 'line') {
    return (
      <motion.p {...presets.content} className={cn('bw-body-md text-muted-foreground py-2', className)} role="status">
        {title ?? t('No items scheduled')}
      </motion.p>
    );
  }
  return (
    <motion.div
      {...presets.content}
      className={cn('flex flex-col items-center justify-center py-16 px-6 text-center', className)}
    >
      <div className="w-16 h-16 rounded-full bg-card flex items-center justify-center mb-4 text-muted-foreground">
        {icon || <Sparkles className="w-8 h-8" />}
      </div>
      <h4 className="bw-h3 text-foreground mb-1">{title ?? t('No items scheduled')}</h4>
      <p className="bw-body-sm text-muted-foreground max-w-xs">
        {description ?? t('When new items are created or confirmed, they will show up here.')}
      </p>
      {action && (
        <PillButton onClick={action.onClick} icon={action.icon} fullWidth={false} className="mt-6 min-w-[200px]">
          {action.label}
        </PillButton>
      )}
    </motion.div>
  );
};

/**
 * A list while it loads: rows in the shape of the real ones, the same height, so nothing jumps when they arrive.
 * Every page and sheet waits this way: never an empty page with a spinner, never the word "Loading…" alone.
 *   <SkeletonRows />                              rows in one card (Band, gear, to-dos)
 *   <SkeletonRows look="cards" lead="circle" />   one card each (Members)
 *   <SkeletonRows look="plain" count={3} />       no card: song rows, a sheet's lines
 */
export const SkeletonRows: React.FC<{
  count?: number;
  /** What is loading, for screen readers ("Loading songs"). */
  label?: string;
  className?: string;
  look?: 'card' | 'cards' | 'plain';
  /** What the real row starts with: a person or an icon, a date, a box to tick. */
  lead?: 'circle' | 'date' | 'box';
  /** The real row ends with a button. */
  withAction?: boolean;
}> = ({ count = 4, label, className, look = 'card', lead, withAction = false }) => {
  const t = useT();
  const bar = 'rounded-full bg-foreground/10 animate-pulse motion-reduce:animate-none';
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label ?? t('Loading')}
      data-bw-loading=""
      className={cn('w-full flex flex-col', look === 'card' && 'rounded-[24px] bg-card overflow-hidden', look === 'cards' && 'gap-2', className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className={cn('flex items-center gap-3 min-h-[72px] py-3', look !== 'plain' && 'px-4', look === 'cards' ? 'rounded-[24px] bg-card' : i > 0 && 'border-t border-border')}
        >
          {lead && <span className={cn(bar, 'shrink-0', lead === 'circle' ? 'w-11 h-11' : lead === 'date' ? 'w-10 h-10 rounded-[12px]' : 'w-6 h-6 rounded-[6px]')} />}
          <span className="flex-1 min-w-0 flex flex-col gap-2">
            <span className={cn(bar, 'h-4')} style={{ width: `${70 - ((i * 17) % 30)}%` }} />
            <span className={cn(bar, 'h-3')} style={{ width: `${45 - ((i * 11) % 20)}%` }} />
          </span>
          {withAction && <span className={cn(bar, 'w-20 h-11 shrink-0')} />}
        </div>
      ))}
    </div>
  );
};
