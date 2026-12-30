import React from 'react';
import { AlertCircle, CheckCircle2 } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import type { SaveState } from '@/lib/saveAction';
import { withoutRetryWords } from '@/lib/userError';
import { noteTrouble } from '@/lib/reviewMemory';

/**
 * What "Ask an admin" does inside a screen that lists the admins itself
 * (Members, 219). Anywhere else the app opens Members.
 */
export const AskAdminHere = React.createContext<(() => void) | null>(null);
/** A private song (My songs): nobody else decides about it, so a refusal never sends to an admin. */
export const NoAdmins = React.createContext(false);
const openMembers = () => window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'bandMembers' } }));

/**
 * An action that did not work, said next to its button (Dec 20 feedback
 * 198, 211, 254, 271): the reason in the app's language and Try again (or
 * another way forward: "See Marta", "Ask an admin"). It stays until the user
 * acts; screen readers hear it at once (role="alert").
 */
export const ActionError: React.FC<{
  message: string;
  onRetry?: () => void;
  /** Replaces Try again, e.g. "See Marta" with what opens her page. */
  action?: { label: string; onClick: () => void };
  retrying?: boolean;
  /** Refused for good (219): Ask an admin, whatever the words, never Try again. */
  refused?: boolean;
  className?: string;
}> = ({ message, onRetry, action, retrying, refused = false, className }) => {
  const t = useT();
  const askHere = React.useContext(AskAdminHere);
  const noAdmins = React.useContext(NoAdmins);
  // It opens above its button, which may be at the bottom of the screen: all of it shows, Try again included.
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' });
    noteTrouble(); // no review card today (lib/reviewAsk)
  }, [message]);
  // Hub review of 316: a permission refusal never helps on Try again; the way
  // forward is an admin, so it opens the band's members (admins listed there).
  // The same for who stopped being one (219).
  const refusal = !action && (refused || [
    t('Only band admins can do this.'),
    t('Not saved: you’re not an admin anymore.'),
    t('Not saved. You can’t change this anymore: ask a band admin.'),
    t('Only band admins can change gear kits.'),
  ].some((m) => message.includes(m)));
  const adminOnly = refusal && !noAdmins;
  const act = action
    ?? (adminOnly
      ? { label: t('Ask an admin'), onClick: askHere ?? openMembers }
      : onRetry
        ? { label: t('Try again'), onClick: onRetry }
        : null);
  const text = refusal && noAdmins ? t('Not saved. This song is in another account of yours, or it was deleted.') : !action && !adminOnly && onRetry ? withoutRetryWords(message) : message;
  return (
    <div
      ref={box}
      role="alert"
      data-bw-action-error=""
      className={cn('scroll-my-6 flex flex-col gap-3 p-4 rounded-[20px] border-2 border-destructive text-destructive', className)}
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 shrink-0 mt-px" />
        <p className="text-[14px] leading-[1.4] font-medium [overflow-wrap:anywhere]">{text}</p>
      </div>
      {act && (
        <PillButton variant="outline" size="md" fullWidth={false} className="self-start" onClick={act.onClick} loading={retrying}>
          {act.label}
        </PillButton>
      )}
    </div>
  );
};

/**
 * How the last save went, next to its button: nothing while idle, "Saved"
 * for a moment after a save, the error with Try again after a failure.
 * Always rendered (an empty polite live region), so "Saved" is read aloud.
 *
 *   <SaveStatus save={save} />                 // from useSaveAction
 *   <SaveStatus state={state} onRetry={retry} />
 */
export const SaveStatus: React.FC<{
  save?: { state: SaveState; retry: () => unknown };
  state?: SaveState;
  onRetry?: () => void;
  action?: { label: string; onClick: () => void };
  className?: string;
}> = ({ save, state: own, onRetry, action, className }) => {
  const state = own ?? save?.state ?? { status: 'idle' };
  const retry = onRetry ?? (save ? () => void save.retry() : undefined);
  return (
    <div className={cn(state.status === 'idle' || state.status === 'saving' ? 'contents' : '', className)}>
      <span role="status" aria-live="polite" className={state.status === 'saved' ? 'flex items-center gap-2 bw-label-sm text-success' : 'sr-only'}>
        {state.status === 'saved' && (
          <>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {state.message}
          </>
        )}
      </span>
      {state.status === 'error' && <ActionError message={state.message} refused={state.refused} onRetry={retry} action={action} />}
    </div>
  );
};
