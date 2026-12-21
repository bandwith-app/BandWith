import { useCallback, useEffect, useRef, useState } from 'react';
import { t as translate } from './i18n';
import { UserError, userMessage } from './userError';
import { showAppToast } from './appToast';

/**
 * "Saved" only when it really saved (Dec 20 feedback, cases 93-316): every
 * save says how it went, in one way. Saved: a short "Saved" next to the
 * button (or a toast when the form closes). Not saved: the error stays next
 * to the button, in the app's language, with Try again, until the user
 * tries again or changes something; what they typed is not touched.
 *
 *   const save = useSaveAction(() => saveBand(form), { fallback: t('Band details not saved') });
 *   <PillButton onClick={async () => (await save.run()) && onClose()} loading={save.saving}>…</PillButton>
 *   <SaveStatus save={save} />
 *
 * The write itself must fail when nothing was saved: use `requireWritten`
 * for Supabase updates, which answer a refusal by row-level security with
 * zero rows and no error (case 219).
 */
export type SaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; message: string }
  | { status: 'error'; message: string };

export interface SaveAction<A extends unknown[], R> {
  state: SaveState;
  saving: boolean;
  /** The error text, in the app's language, or null. */
  error: string | null;
  /** Runs the save. Never throws: resolves true when it saved, false when it failed (or one was already running). */
  run: (...args: A) => Promise<boolean>;
  /** Runs the last save again, with the same arguments. */
  retry: () => Promise<boolean>;
  /** Back to idle (e.g. when the user edits again). */
  reset: () => void;
}

export interface SaveActionOptions<R> {
  /** What failed, in words, already translated: "Not saved", "Band details not saved". The reason is added. */
  fallback: string;
  /** The success text (default "Saved"); false for none. */
  saved?: string | false;
  /** Also show the success as the app toast: for a form that closes on save. */
  toast?: boolean;
  /** How long "Saved" stays next to the button (ms, default 4000). Errors stay. */
  savedFor?: number;
  onSaved?: (result: R) => void;
}

export function useSaveAction<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  options: SaveActionOptions<R>
): SaveAction<A, R> {
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const optsRef = useRef(options);
  optsRef.current = options;
  const lastArgs = useRef<A | null>(null);
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(async (...args: A): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    lastArgs.current = args;
    setState({ status: 'saving' });
    let result: R;
    try {
      result = await fnRef.current(...args);
    } catch (e) {
      inFlight.current = false;
      if (alive.current) setState({ status: 'error', message: userMessage(e, optsRef.current.fallback) });
      return false;
    }
    inFlight.current = false;
    const o = optsRef.current;
    const message = o.saved === false ? '' : o.saved ?? translate('Saved');
    if (alive.current) setState(message ? { status: 'saved', message } : { status: 'idle' });
    if (message && o.toast) showAppToast(message, 'success');
    // Outside the try: a screen's own follow-up never turns a real save into "Not saved".
    o.onSaved?.(result);
    return true;
  }, []);

  const retry = useCallback(() => run(...((lastArgs.current ?? []) as A)), [run]);
  const reset = useCallback(() => setState((s) => (s.status === 'saving' ? s : { status: 'idle' })), []);

  // "Saved" fades back to nothing; an error stays.
  useEffect(() => {
    if (state.status !== 'saved') return;
    const timer = setTimeout(() => setState((s) => (s === state ? { status: 'idle' } : s)), optsRef.current.savedFor ?? 4000);
    return () => clearTimeout(timer);
  }, [state]);

  return {
    state,
    saving: state.status === 'saving',
    error: state.status === 'error' ? state.message : null,
    run,
    retry,
    reset,
  };
}

/** A write that changed nothing: the server refused it quietly (row-level security). */
export class NotSavedError extends UserError {}

/**
 * The rows a Supabase write returned, or an error: its own error, or
 * `NotSavedError` when it changed no row (call `.select()` on the update so
 * the rows come back). `notSaved` is the text for that case, translated.
 */
export function requireWritten<T>(
  res: { data: T[] | T | null; error: unknown },
  notSaved: string = translate('Not saved. You can’t change this any more: ask a band admin.')
): T[] {
  // `.single()` on zero rows answers PGRST116: the same quiet refusal.
  const code = (res.error as { code?: unknown } | null)?.code;
  if (code === 'PGRST116') throw new NotSavedError(notSaved);
  if (res.error) throw res.error;
  const rows = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
  if (rows.length === 0) throw new NotSavedError(notSaved);
  return rows;
}
