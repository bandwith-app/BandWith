import { useEffect, useState } from 'react';
import { haptic } from '@/lib/haptics';

/** How long a toast with an action (Undo) stays. */
export const ACTION_TOAST_MS = 8000;

/** The app's bottom toast (AuthenticatedApp): one at a time, the last one set wins. */
export interface SaveToast {
  message: string;
  type: 'success' | 'error' | 'info';
  minimal?: boolean;
  action?: {
    label: string;
    onClick: () => void | Promise<void>;
  };
  duration?: number;
}

/**
 * The toast on screen and its setter. A toast goes away by itself after its
 * time (`duration`, else 8 s with an action, 5 s without); a toast set as
 * the last one's time runs out keeps its own full time.
 */
export function useSaveToast() {
  const [saveToast, setSaveToast] = useState<SaveToast | null>(null);
  useEffect(() => {
    if (!saveToast) return;
    if (saveToast.type === 'success') {
      haptic.confirm();
    } else if (saveToast.type === 'error') {
      haptic.delete();
    }
    const duration = saveToast.duration || (saveToast.action ? ACTION_TOAST_MS : 5000);
    // Clears this toast only: one set meanwhile stays, even when this timer
    // fires after it is set but before this effect's cleanup runs.
    const shown = saveToast;
    const timer = setTimeout(() => setSaveToast((current) => (current === shown ? null : current)), duration);
    return () => clearTimeout(timer);
  }, [saveToast]);
  return [saveToast, setSaveToast] as const;
}
