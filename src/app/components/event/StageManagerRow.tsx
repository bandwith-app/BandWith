import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, Volume2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { spot } from '@/lib/spotlight';
import type { StageManagerChoice } from '@/lib/stageManager';
import { useAtRehearsal } from '@/lib/atRehearsal';

/**
 * Who is this event's stage manager (plans L4, migration 219).
 *
 * - Admins: "Stage manager: Admins only" or the member's name; tapping it
 *   lists the band's members, one tap names one (or gives it back to the
 *   admins only). Saved at once; a save that fails says so and changes nothing.
 * - The member named: told so, with nothing to change.
 * - Everyone else: nothing (the parent doesn't render it).
 *
 * The list opens in the card itself, so it fits every screen and posture
 * with no layer of its own.
 */
export const StageManagerRow: React.FC<{
  /** The viewer may name someone (a band admin). */
  canAssign: boolean;
  /** The viewer is the member named. */
  mine: boolean;
  /** events.stage_manager_user_id as loaded. */
  current: string | null;
  choices: StageManagerChoice[];
  online: boolean;
  /** Saves; resolves with an error when it didn't (`say`: the server's reason, in the app's words). */
  onAssign: (userId: string | null) => Promise<{ error: Error | null; say?: string }>;
  className?: string;
}> = ({ canAssign, mine, current, choices, online, onAssign, className }) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const [open, setOpen] = useState(false);
  /** What the admin just picked, shown until the event comes back with it. */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  /** A save that failed: true, or the reason to show. */
  const [failed, setFailed] = useState<boolean | string>(false);
  useEffect(() => setPicked(undefined), [current]);

  const shown = picked !== undefined ? picked : current;
  const name = shown ? choices.find((c) => c.userId === shown)?.name ?? t('A member') : null;

  if (!canAssign) {
    if (!mine) return null;
    return (
      <div className={cn('bg-card rounded-[16px] p-4 flex items-start gap-3', className)} role="group" aria-label={t('Playback')} {...spot('stage')}>
        <Volume2 className="w-5 h-5 shrink-0 text-success mt-0.5" aria-hidden />
        <span className="flex flex-col gap-0.5 flex-1 min-w-0">
          <span className="bw-body-md">{t('You run playback for this one')}</span>
          <span className="bw-body-sm text-muted-foreground">{(atRehearsal ? t('In the rehearsal you play the audio and move everyone’s screen, like an admin.') : t('In Live you play the audio and move everyone’s screen, like an admin.'))}</span>
        </span>
        <AcademyHelpButton article="stage-manager" size="sm" />
      </div>
    );
  }

  const pick = async (userId: string | null) => {
    if (saving || userId === shown) return;
    haptic.tap();
    setFailed(false);
    setSaving(true);
    const before = picked;
    setPicked(userId);
    const { error, say } = await onAssign(userId);
    setSaving(false);
    if (error) {
      setPicked(before);
      setFailed(say || true);
    }
  };

  const options: { userId: string | null; label: string }[] = [{ userId: null, label: t('Admins only') }, ...choices.map((c) => ({ userId: c.userId, label: c.name }))];

  return (
    <div className={cn('bg-card rounded-[16px] p-4 flex flex-col gap-3', className)} role="group" aria-label={t('Playback')} {...spot('stage')}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="flex items-center gap-3 text-left min-h-11 flex-1 min-w-0"
          onClick={() => {
            haptic.tap();
            setOpen((o) => !o);
          }}
          aria-expanded={open}
        >
          <Volume2 className={cn('w-5 h-5 shrink-0', name ? 'text-success' : 'text-muted-foreground')} aria-hidden />
          <span className="flex flex-col gap-0.5 flex-1 min-w-0">
            <span className="bw-body-md flex flex-wrap gap-x-1.5">
              <span>{t('Playback')}:</span>
              <span className="min-w-0 break-words">{name ?? t('Admins only')}</span>
            </span>
            <span className="bw-body-sm text-muted-foreground">{(atRehearsal ? t('Plays the audio and moves everyone’s screen in the rehearsal. Admins always can.') : t('Plays the audio and moves everyone’s screen in Live. Admins always can.'))}</span>
          </span>
          <ChevronDown className={cn('w-4 h-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
        <AcademyHelpButton article="stage-manager" size="sm" />
      </div>
      {open && (
        <div role="radiogroup" aria-label={t('Who runs playback')} className="flex flex-col">
          {options.map((o) => {
            const on = o.userId === shown;
            return (
              <button
                key={o.userId ?? 'admins'}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={o.label}
                disabled={saving || (!online && !on)}
                onClick={() => void pick(o.userId)}
                className="flex items-center gap-3 min-h-11 text-left disabled:opacity-50"
              >
                <span
                  className={cn('w-5 h-5 shrink-0 rounded-full border flex items-center justify-center', on ? 'border-transparent bg-foreground text-background' : 'border-muted-foreground/60')}
                  aria-hidden
                >
                  {on && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="bw-body-md flex-1 min-w-0 break-words">{o.label}</span>
              </button>
            );
          })}
          {choices.length === 0 && <p className="bw-body-sm text-muted-foreground pt-1">{t('No members to name yet: invite them to the band first.')}</p>}
          {!online && <p className="bw-body-sm text-muted-foreground pt-1">{t('Needs internet to change.')}</p>}
          {/* What happens next (audit 12-15 C-5, migration 257): the member named is told. */}
          {choices.length > 0 && online && (
            <p className="bw-body-sm text-muted-foreground pt-1" data-testid="stage-manager-next">
              {shown && name && !mine ? t('{name} gets a notification.', { name }) : t('The member you pick gets a notification.')}
            </p>
          )}
        </div>
      )}
      {failed && (
        <p className="bw-body-sm text-destructive" role="alert">
          {typeof failed === 'string' ? failed : t('Not saved. Check your connection and try again.')}
        </p>
      )}
    </div>
  );
};
