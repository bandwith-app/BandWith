import React, { useEffect, useRef, useState } from 'react';
import { PillButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';

/**
 * Save in a Rider & stage sheet (case 257): while it saves the fields stay
 * as typed; a save that fails keeps them, says so inside the sheet and puts
 * Try again above Save. Typing again takes the message away.
 */
export function useSheetSave<T>(onSave: (value: T) => Promise<boolean>) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Not saved, as far as this device knows, and no save since: Save is needed even with the old values typed back. */
  const [unsettled, setUnsettled] = useState(false);
  const save = async (value: T) => {
    setSaving(true);
    setFailed(false);
    let ok = false;
    try {
      ok = await onSave(value);
    } catch (e) {
      console.warn('[rider] sheet save:', e);
    }
    setSaving(false);
    setFailed(!ok);
    setUnsettled(!ok);
    return ok;
  };
  return { saving, failed, unsettled, save, edited: () => setFailed(false), reset: () => setFailed(false) };
}

/**
 * Runs `init` when the sheet opens, never while it is open: a stage that
 * changes underneath (a failed save put back, a reload) leaves the typed
 * text alone.
 */
export function useOnOpen(open: boolean, init: () => void) {
  const wasOpen = useRef(false);
  // No dependency list on purpose: it looks at every render, and acts only
  // on the one where the sheet went from closed to open.
  useEffect(() => {
    if (open && !wasOpen.current) init();
    wasOpen.current = open;
  });
}

export const SheetSaveFooter: React.FC<{ saving: boolean; failed: boolean; /** Nothing changed yet. */ idle?: boolean; onSave: () => void }> = ({ saving, failed, idle, onSave }) => {
  const t = useT();
  if (!failed) {
    return (
      <PillButton loading={saving} idle={idle} onClick={onSave}>
        {t('SAVE')}
      </PillButton>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p role="alert" className="bw-body-sm font-medium text-sheet-foreground rounded-[12px] bg-destructive/25 px-3 py-2">
        {t('Not saved. Your text is here.')}
      </p>
      {/* A phone held sideways: side by side, so the typed text stays in view. */}
      <div className="flex flex-col gap-2 [@media(max-height:520px)]:flex-row">
        <PillButton loading={saving} onClick={onSave}>
          {t('Try again')}
        </PillButton>
        <PillButton variant="outline" className="border-sheet-foreground text-sheet-foreground" disabled={saving} onClick={onSave}>
          {t('SAVE')}
        </PillButton>
      </div>
    </div>
  );
};
