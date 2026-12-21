import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { t as translate } from './i18n';
import { userMessage } from './userError';

/**
 * "Couldn't load" is not "nothing here" (Dec 20 feedback, cases 60-313): a
 * read that failed never shows the empty state ("No files yet", "Nothing
 * scheduled", everyone Free, $0) nor its actions (Add files, Mark as
 * received). It says it couldn't load, with Try again. A copy kept on the
 * device may stay on screen, but says how old it is.
 *
 *   const files = useLoad(() => must(supabase.from('band_files').select('*')), [bandId]);
 *   if (files.status === 'error') return <LoadFailed message={couldNotLoadFiles} onRetry={files.retry} />;
 *   if (files.status === 'loading') return <SkeletonRows />;
 *   return files.data.length ? <List … /> : <EmptyState … />;
 *
 * or with `<Loadable>` (src/app/components/bw/LoadFailed.tsx).
 */
export type LoadState<T> =
  | { status: 'loading'; data?: T }
  | { status: 'ready'; data: T }
  /** `data`: an older copy still on screen (from the device), if any. */
  | { status: 'error'; message: string; data?: T };

export type Load<T> = LoadState<T> & {
  retry: () => void;
  /** Re-reads quietly: the data on screen stays until the new data arrives. */
  reload: () => void;
};

/** The data of a Supabase read, or its error thrown: a failed read must not look like an empty list. */
export function must<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/** Awaits a Supabase query and returns `must(...)` of it. */
export async function mustAwait<T>(query: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  return must(await query);
}

/**
 * Runs `fn` when `deps` change (and on retry), with loading / ready / error.
 * A failed read keeps the data it had (marked as error), so a screen can
 * show an older copy with a line saying it is old. `enabled: false` waits.
 */
export function useLoad<T>(
  fn: () => Promise<T>,
  deps: DependencyList,
  opts: { enabled?: boolean; fallback?: string } = {}
): Load<T> {
  const { enabled = true } = opts;
  const [state, setState] = useState<LoadState<T>>({ status: 'loading' });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const fallbackRef = useRef(opts.fallback);
  fallbackRef.current = opts.fallback;
  const seq = useRef(0);
  const [nonce, setNonce] = useState(0);
  const quiet = useRef(false);
  // The data on screen belongs to these deps: other deps (another band,
  // another gig) never show it as their "older copy".
  const dataDeps = useRef<DependencyList | null>(null);
  const sameDeps = (a: DependencyList | null) => !!a && a.length === deps.length && a.every((v, i) => Object.is(v, deps[i]));

  useEffect(() => {
    if (!enabled) {
      // Switched off (no band yet, or the band went): a load still running is
      // dropped, and data from other deps never stays on screen.
      ++seq.current;
      if (!sameDeps(dataDeps.current)) {
        dataDeps.current = null;
        setState((s) => (s.status === 'loading' && s.data === undefined ? s : { status: 'loading' }));
      }
      return;
    }
    const mine = ++seq.current;
    const keep = sameDeps(dataDeps.current);
    if (!keep) dataDeps.current = null;
    if (!quiet.current || !keep) setState((s) => ({ status: 'loading', data: keep ? s.data : undefined }));
    quiet.current = false;
    const forDeps = deps;
    fnRef.current().then(
      (data) => {
        if (mine !== seq.current) return;
        dataDeps.current = forDeps;
        setState({ status: 'ready', data });
      },
      (e) => {
        if (mine !== seq.current) return;
        const message = userMessage(e, fallbackRef.current ?? translate('Couldn’t load'));
        setState((s) => ({ status: 'error', message, data: sameDeps(dataDeps.current) ? s.data : undefined }));
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, nonce, ...deps]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  const reload = useCallback(() => {
    quiet.current = true;
    setNonce((n) => n + 1);
  }, []);

  return Object.assign({}, state, { retry, reload });
}
