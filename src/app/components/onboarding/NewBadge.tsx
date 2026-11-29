import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { isDemoMode } from '@/lib/supabase';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';
import { BADGES_CHANGED, badgeShown, markPlaceSeen, type NewPlace } from '@/lib/whatsNew';

/**
 * "New" on a place this release changed (Part N, src/lib/whatsNew.ts), for
 * accounts that used the app before. `useNewBadge` says whether it shows
 * and gives the call that hides it for good (when the place is opened).
 */
export function useNewBadge(place: NewPlace): { shown: boolean; seen: () => void } {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const createdAt = (user as { created_at?: string } | null)?.created_at ?? null;
  const read = () => badgeShown(place, { userId, createdAt, demo: isDemoMode });
  const [shown, setShown] = useState(read);
  useEffect(() => {
    setShown(read());
    const again = () => setShown(read());
    window.addEventListener(BADGES_CHANGED, again);
    return () => window.removeEventListener(BADGES_CHANGED, again);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, userId, createdAt]);
  return { shown, seen: () => markPlaceSeen(userId, place) };
}

/** The small lime pill. Text for screen readers comes with the row's own name. */
export const NewBadge: React.FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  return (
    <span
      data-new-badge
      className={cn(
        'inline-flex items-center shrink-0 h-5 px-2 rounded-full bg-accent text-accent-foreground bw-label-sm leading-none',
        className,
      )}
    >
      {t('New')}
    </span>
  );
};
