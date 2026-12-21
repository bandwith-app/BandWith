import React, { useCallback, useEffect, useRef, useState } from 'react';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { userMessage } from '@/lib/userError';
import { useT } from '@/lib/i18n';

/**
 * One guard for every form (Dec 20 feedback, cases 19-24, 94-267): if I typed
 * something, the app asks the same question before I lose it, whatever the
 * way out. Empty or unchanged, it just closes.
 *
 *   const guard = useLeaveGuard({ dirty, onSave: save });
 *   <BwSheet open onClose={() => guard.leave(onClose)} …>…</BwSheet>
 *   {guard.sheet}
 *
 * or, for a sheet, one prop: `<BwSheet leaveGuard={{ dirty, onSave: save }} …>`.
 *
 * - `leave(proceed)`: asks first if dirty, else runs `proceed` now. Wrap
 *   every close of the form with it (X, Cancel, header Back, a tap outside).
 * - While dirty the guard is registered with `runGuarded` (unsavedGuard.ts),
 *   so the tab bar, other rows in a list, notifications and Back ask too.
 * - While dirty the browser asks before a reload or closing the tab.
 * - `onSave` (optional): Save saves and leaves; if it throws, the sheet stays
 *   with the error (in the app's language) and Try again. Without it the
 *   sheet offers Keep editing / Discard.
 * - `kind: 'draft'` for long forms that keep a draft: "Save as a draft?",
 *   "Save draft".
 */
export interface LeaveGuardOptions {
  dirty: boolean;
  onSave?: () => unknown | Promise<unknown>;
  /** Runs on Discard, before leaving (reset the form, clear its draft). */
  onDiscard?: () => void;
  kind?: 'changes' | 'draft';
  /** A more precise question, e.g. "Save the lineup?" or "Save 10 changes?". */
  title?: string;
  body?: string;
  /** Above the layer it guards (default 170). */
  zIndex?: number;
  /** Ask the browser before a reload or closing the tab while dirty (default true). */
  beforeUnload?: boolean;
}

export interface LeaveGuard {
  /** Runs `proceed` now, or after asking when there are changes. */
  leave: (proceed: () => void) => void;
  /** The question; render it once, anywhere in the form. */
  sheet: React.ReactElement;
  /** The question is on screen. */
  asking: boolean;
}

interface Pending {
  proceed: () => void;
  cancel: () => void;
}

export function useLeaveGuard(options: LeaveGuardOptions): LeaveGuard {
  const t = useT();
  const { dirty, kind = 'changes', beforeUnload = true } = options;
  const opts = useRef(options);
  opts.current = options;
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = useCallback((proceed: () => void, cancel: () => void) => {
    setError(null);
    setPending({ proceed, cancel });
  }, []);

  useUnsavedGuard(dirty, ask);

  useEffect(() => {
    if (!dirty || !beforeUnload) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, beforeUnload]);

  const leave = useCallback(
    (proceed: () => void) => {
      if (!opts.current.dirty) proceed();
      else ask(proceed, () => {});
    },
    [ask]
  );

  const finish = (p: Pending) => {
    setPending(null);
    setError(null);
    p.proceed();
  };

  const save = async () => {
    const p = pending;
    const onSave = opts.current.onSave;
    if (!p || !onSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave();
    } catch (e) {
      setSaving(false);
      setError(userMessage(e, t('Not saved')));
      return;
    }
    setSaving(false);
    finish(p);
  };

  const draft = kind === 'draft';
  const canSave = !!options.onSave;
  const title =
    options.title ?? (!canSave ? t('Leave without saving?') : draft ? t('Save as a draft?') : t('Save your changes?'));
  const body =
    options.body ??
    (!canSave
      ? t('You have unsaved changes. If you leave now, they are lost.')
      : draft
        ? t('Keep what you typed as a draft and finish it later, or discard it.')
        : t('Save to keep your changes, or discard them.'));

  const sheet = (
    <UnsavedChangesSheet
      open={!!pending}
      title={title}
      body={body}
      onSave={canSave ? () => void save() : undefined}
      saveLabel={draft ? t('Save draft') : t('Save')}
      saving={saving}
      error={error}
      zIndex={options.zIndex}
      onKeepEditing={() => {
        const p = pending;
        setPending(null);
        setError(null);
        p?.cancel();
      }}
      onDiscard={() => {
        const p = pending;
        if (!p) return;
        opts.current.onDiscard?.();
        finish(p);
      }}
    />
  );

  return { leave, sheet, asking: !!pending };
}
