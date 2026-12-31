import React from 'react';
import { BwSheet } from '@/app/components/bw/Screen';
import { FormError, PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';

/**
 * "Unsaved changes · Cancel / Save": shown while edits wait for Save (the
 * gig's setlist in its overview). Rendered as the last row of the screen or
 * sheet that holds the changes, not as a fixed layer, so it stays inside its
 * pane on the iPhone Duo and the iPad.
 */
export const UnsavedChangesBar: React.FC<{
  onCancel: () => void;
  onSave: () => void;
  saving?: boolean;
  error?: string | null;
  className?: string;
  /** Inside a sheet's footer: no top border or safe-area padding of its own. */
  inSheet?: boolean;
}> = ({ onCancel, onSave, saving, error, className, inSheet }) => {
  const t = useT();
  return (
    <div
      role="region"
      aria-label={t('Unsaved changes')}
      className={cn(
        'shrink-0 flex flex-col gap-2',
        !inSheet && 'border-t border-border bg-background px-4 pt-3',
        className
      )}
      style={inSheet ? undefined : { paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
    >
      {error && <FormError>{error}</FormError>}
      <div className="flex items-center gap-3 w-full max-w-[640px] mx-auto">
        <span className="bw-label-sm flex-1 min-w-0 truncate" aria-live="polite">
          {t('Unsaved changes')}
        </span>
        {/* In a dark sheet the outline follows the sheet's text colour (it was black on black). */}
        <PillButton variant="outline" size="md" fullWidth={false} onClick={onCancel} disabled={saving} className={inSheet ? 'border-current text-current' : undefined}>
          {t('Cancel')}
        </PillButton>
        <PillButton size="md" fullWidth={false} onClick={onSave} loading={saving}>
          {t('Save')}
        </PillButton>
      </div>
    </div>
  );
};

/**
 * Leaving with changes that aren't saved (Dec 20 feedback 19-267: the same
 * question everywhere): Save (or Save draft) / Keep editing / Discard. The
 * sheet's X, the scrim, a swipe down and Back keep editing. Without `onSave`
 * (nothing to save, e.g. a poll not published yet) it offers Keep editing /
 * Discard. If saving fails the error stays here and Save reads Try again.
 * Most forms get it through `useLeaveGuard` (LeaveGuard.tsx), not directly.
 */
export const UnsavedChangesSheet: React.FC<{
  open: boolean;
  title: string;
  body?: string;
  onSave?: () => void;
  /** The primary button: "Save" (default) or "Save draft". */
  saveLabel?: string;
  onDiscard: () => void;
  /** What goes on without saving and keeps the changes here ("Open without them"), instead of Discard. The X keeps editing. */
  goOnLabel?: string;
  onKeepEditing: () => void;
  saving?: boolean;
  error?: string | null;
  /** Above the layer it guards (default 170). */
  zIndex?: number;
}> = ({ open, title, body, onSave, saveLabel, onDiscard, goOnLabel, onKeepEditing, saving, error, zIndex = 170 }) => {
  const t = useT();
  return (
    <BwSheet
      open={open}
      onClose={() => {
        if (!saving) onKeepEditing();
      }}
      overline={t('Unsaved changes')}
      title={title}
      // The X keeps editing too; named Close so "Keep editing" is one button.
      closeLabel={t('Close')}
      tone="light"
      zIndex={zIndex}
      portal
      footer={
        <div className="flex flex-col gap-2">
          {onSave && (
            <PillButton onClick={onSave} loading={saving}>
              {error ? t('Try again') : saveLabel ?? t('Save')}
            </PillButton>
          )}
          {!goOnLabel && (
            <PillButton variant={onSave ? 'outline' : undefined} onClick={onKeepEditing} disabled={saving}>
              {t('Keep editing')}
            </PillButton>
          )}
          <PillButton variant={onSave && !goOnLabel ? 'ghost' : 'outline'} onClick={onDiscard} disabled={saving}>
            {goOnLabel ?? t('Discard')}
          </PillButton>
        </div>
      }
    >
      {error && <FormError className="mb-3">{error}</FormError>}
      <p data-leave-question="" className="bw-body-md text-muted-foreground">
        {body ?? t('Your changes are only on this device until you save them. Members are notified once, after you save.')}
      </p>
    </BwSheet>
  );
};
