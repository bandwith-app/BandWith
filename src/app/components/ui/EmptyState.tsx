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
 * Part U (U1.7): rows that stand in for a list while it loads, the same
 * height as the real rows so nothing jumps when they arrive.
 */
export const SkeletonRows: React.FC<{ count?: number; label?: string; className?: string; withAction?: boolean }> = ({
  count = 4,
  label,
  className,
  withAction = false,
}) => {
  const t = useT();
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label ?? t('Loading')}
      className={cn('flex flex-col rounded-[24px] bg-card overflow-hidden', className)}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden className={cn('flex items-center gap-3 px-4 min-h-[72px] py-3', i > 0 && 'border-t border-border')}>
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <span className="h-4 rounded-full bg-muted animate-pulse motion-reduce:animate-none" style={{ width: `${70 - ((i * 17) % 30)}%` }} />
            <span className="h-3 rounded-full bg-muted animate-pulse motion-reduce:animate-none" style={{ width: `${45 - ((i * 11) % 20)}%` }} />
          </div>
          {withAction && <span className="w-20 h-11 rounded-full bg-muted animate-pulse motion-reduce:animate-none shrink-0" />}
        </div>
      ))}
    </div>
  );
};
