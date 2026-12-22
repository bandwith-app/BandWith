import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIsPresent } from 'motion/react';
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
 *   A second argument replaces `onSave` for this question only.
 * - While dirty the guard is registered with `runGuarded` (unsavedGuard.ts),
 *   so the tab bar, other rows in a list, notifications and Back ask too.
 * - While dirty the browser asks before a reload or closing the tab.
 * - `onSave` (optional): Save saves and leaves; if it throws or resolves
 *   `false` (as `useSaveAction().run` does), the question stays with the
 *   error (in the app's language) and Try again. Without it the question
 *   offers Keep editing / Discard. If `onSave` closes the form (the
 *   onSaved of useSaveAction), the close runs once more after it: keep the
 *   form's close idempotent (a setState, not a history step).
 * - `busy`: the form's own Save is running; see the option.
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
  /**
   * A save of the form is running (e.g. `persist.saving` of its own Save
   * button): the form's own ways out do nothing until it ends. A move made
   * meanwhile (navigation) waits without a question: it goes on once the
   * save worked and the form is clean, or the question opens, with the
   * reason (`saveError`), if it failed. Pass this instead of turning
   * `dirty` off while saving.
   */
  busy?: boolean;
  /**
   * The question's own Save has been running for long (a very weak signal): Keep editing and Discard
   * work again, and the save goes on by itself. Pass it with `onSave` undefined.
   */
  slow?: boolean;
}

export interface LeaveGuard {
  /** Runs `proceed` now, or after asking when there are changes. */
  leave: (proceed: () => void, onSave?: () => unknown | Promise<unknown>) => void;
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
  /** This question's own Save, instead of the form's. */
  onSave?: () => unknown | Promise<unknown>;
  /** Asked while the form's own save ran: goes on by itself if that save leaves the form clean. */
  waited?: boolean;
}

export function useLeaveGuard(options: LeaveGuardOptions): LeaveGuard {
  const t = useT();
  const { kind = 'changes', beforeUnload = true } = options;
  // Fading out, the form is closed: nothing in it is left to lose.
  const present = useIsPresent();
  const dirty = options.dirty && present;
  // Its save closed it: a move that waited goes on, though it still says busy.
  const busy = !!options.busy && present;
  const opts = useRef(options);
  opts.current = options;
  const [pending, setPending] = useState<Pending | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const pendingRef = useRef<Pending | null>(null);
  pendingRef.current = pending;
  const savingRef = useRef(false);
  /** Which of the question's saves: one it was left without waiting for decides nothing any more. */
  const saveRun = useRef(0);

  const ask = useCallback((next: Pending) => {
    // A second request while the question is open: the first one is answered "keep editing".
    const prev = pendingRef.current;
    if (prev && prev !== next) prev.cancel();
    next.waited = !!opts.current.busy;
    pendingRef.current = next;
    setError(null);
    setFailed(false);
    setPending(next);
  }, []);

  // Still asked while the question's own Save runs: a move made meanwhile replaces the first one.
  useUnsavedGuard(dirty || saving, (proceed, cancel) => ask({ proceed, cancel, fromNav: true }));

  // The form closed or saved under the question (not by the question's own
  // Save): nothing is left to lose, so the question goes and whoever asked
  // hears "keep editing". Also on unmount.
  const drop = useCallback(() => {
    const p = pendingRef.current;
    if (!p) return;
    pendingRef.current = null;
    setPending(null);
    setError(null);
    setFailed(false);
    p.cancel();
  }, []);
  // Decided after the render that follows a save, never on a value read too early.
  useEffect(() => {
    const p = pendingRef.current;
    // The save it waited for failed: the question is open now, and only its answer decides.
    if (p?.waited && !busy && dirty) p.waited = false;
    if (dirty || saving || busy) return;
    if (!p) return;
    // Clean now: a move that waited for the form's save goes on; otherwise
    // the form closed under the question, and whoever asked hears "keep editing".
    // Refused for good (219): clean because the saved values are back, not because it saved.
    if (p.waited && !opts.current.saveError) finishRef.current(p);
    else drop();
  }, [dirty, saving, busy, drop]);
  // Unmounted while the question's own Save runs (that save closed the form,
  // review of 94): the move is not dropped; the save's answer decides it.
  const goneRef = useRef(false);
  useEffect(
    () => () => {
      if (savingRef.current) {
        goneRef.current = true;
        return;
      }
      drop();
    },
    [drop]
  );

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
    (proceed: () => void, onSave?: () => unknown | Promise<unknown>) => {
      // While the form saves, its own ways out wait (it closes or shows why when done).
      if (opts.current.busy) return;
      if (!opts.current.dirty) proceed();
      else ask({ proceed, cancel: () => {}, fromNav: false, onSave });
    },
    [ask]
  );

  function finish(p: Pending) {
    pendingRef.current = null;
    setPending(null);
    setError(null);
    setFailed(false);
    // Navigation took over: the form closes first, then the next screen opens.
    if (p.fromNav) opts.current.onLeave?.();
    p.proceed();
  }

  const finishRef = useRef(finish);
  finishRef.current = finish;

  const save = async () => {
    const onSave = pendingRef.current?.onSave ?? opts.current.onSave;
    if (!pendingRef.current || !onSave || savingRef.current || opts.current.busy) return;
    const mine = ++saveRun.current;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    setFailed(false);
    let ok = true;
    try {
      if ((await onSave()) === false) {
        ok = false;
        if (saveRun.current === mine) setFailed(true);
      }
    } catch (e) {
      ok = false;
      if (saveRun.current === mine) setError(userMessage(e, t('Not saved')));
    }
    if (saveRun.current !== mine) return;
    savingRef.current = false;
    if (goneRef.current) {
      // The form is gone: saved, the move goes on; not saved, it is cancelled.
      const gone = pendingRef.current;
      pendingRef.current = null;
      if (gone) (ok ? gone.proceed : gone.cancel)();
      return;
    }
    setSaving(false);
    // Whoever asks now: another move may have replaced the first one while saving.
    const p = pendingRef.current;
    // Not saved: the question stays with the reason (the effect above takes it
    // away if the form is gone meanwhile).
    if (p && ok) finish(p);
  };

  /** Left while its own Save still runs (only when that is slow). */
  const stopWaiting = () => {
    if (!savingRef.current) return;
    saveRun.current += 1;
    savingRef.current = false;
    setSaving(false);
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
      // Not while the form's own save runs: the move waits for it (see `busy`).
      open={!!pending && (!busy || saving)}
      title={title}
      body={body}
      onSave={canSave ? () => void save() : undefined}
      saveLabel={draft ? t('Save draft') : t('Save')}
      saving={saving && !options.slow}
      error={error ?? (failed ? options.saveError || t('Not saved. Try again.') : options.saveError || null)}
      zIndex={options.zIndex}
      onKeepEditing={() => {
        const p = pending;
        stopWaiting();
        pendingRef.current = null;
        setPending(null);
        setError(null);
        setFailed(false);
        p?.cancel();
      }}
      onDiscard={() => {
        const p = pending;
        if (!p) return;
        stopWaiting();
        opts.current.onDiscard?.();
        finish(p);
      }}
    />
  );

  return { leave, sheet, asking: !!pending };
}
