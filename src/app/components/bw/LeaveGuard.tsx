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
 * - `onSave` (optional): Save saves and leaves; if it throws or resolves
 *   `false` (as `useSaveAction().run` does), the question stays with the
 *   error (in the app's language) and Try again. Without it the question
 *   offers Keep editing / Discard. `onSave` must not close the form itself.
 * - `onLeave`: closes the form when another screen takes over (navigation
 *   through runGuarded) after Save or Discard; BwSheet sets it for you.
 * - `kind: 'draft'` for long forms that keep a draft: "Save as a draft?",
 *   "Save draft".
 */
export interface LeaveGuardOptions {
  dirty: boolean;
  onSave?: () => unknown | Promise<unknown>;
  /** Shown when `onSave` resolves false (e.g. `save.error` from useSaveAction). */
  saveError?: string | null;
  /** Closes the form when navigation (runGuarded) leaves it after Save or Discard. */
  onLeave?: () => void;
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
  /** Asked by navigation (runGuarded), not by the form's own close. */
  fromNav: boolean;
}

export function useLeaveGuard(options: LeaveGuardOptions): LeaveGuard {
  const t = useT();
  const { dirty, kind = 'changes', beforeUnload = true } = options;
  const opts = useRef(options);
  opts.current = options;
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;

  const ask = useCallback((next: Pending) => {
    // A second request while the question is open: the first one is answered "keep editing".
    const prev = pendingRef.current;
    if (prev && prev !== next) prev.cancel();
    pendingRef.current = next;
    setError(null);
    setFailed(false);
    setPending(next);
  }, []);

  useUnsavedGuard(dirty, (proceed, cancel) => ask({ proceed, cancel, fromNav: true }));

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
      else ask({ proceed, cancel: () => {}, fromNav: false });
    },
    [ask]
  );

  const finish = (p: Pending) => {
    pendingRef.current = null;
    setPending(null);
    setError(null);
    setFailed(false);
    // Navigation took over: the form closes first, then the next screen opens.
    if (p.fromNav) opts.current.onLeave?.();
    p.proceed();
  };

  const save = async () => {
    const p = pending;
    const onSave = opts.current.onSave;
    if (!p || !onSave || saving) return;
    setSaving(true);
    setError(null);
    setFailed(false);
    try {
      if ((await onSave()) === false) {
        setSaving(false);
        setFailed(true);
        return;
      }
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
      error={error ?? (failed ? options.saveError || t('Not saved. Try again.') : null)}
      zIndex={options.zIndex}
      onKeepEditing={() => {
        const p = pending;
        pendingRef.current = null;
        setPending(null);
        setError(null);
        setFailed(false);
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
