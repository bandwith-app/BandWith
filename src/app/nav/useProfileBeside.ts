import { useCallback, useEffect, useRef } from 'react';

/**
 * Figma "Duo · Identity" (open): the profile editor sits on the trailing page next to "Who you are", instead of an
 * empty placeholder. When two pages become one (the Duo turned to Laptop or closed), the editor the app opened here
 * leaves, so it does not cover what Settings opened since (Band members…). One with unsaved changes stays.
 * `covered`: a page is in front of Settings (Prices & quotes). The editor comes or leaves only once that page has:
 * opened, it would take its place; closed, it would take it away, with what was being typed there.
 * Returns what the editor calls as it has changes, or none.
 */
export function useProfileBeside({ twoPane, identityOpen, shown, covered, setShown }: {
  twoPane: boolean;
  identityOpen: boolean;
  shown: boolean;
  covered: boolean;
  setShown: (on: boolean) => void;
}): (dirty: boolean) => void {
  const byApp = useRef(false);
  const dirty = useRef(false);
  const shownNow = useRef(shown);
  shownNow.current = shown;
  useEffect(() => {
    if (!twoPane || !identityOpen || covered) return;
    if (!shownNow.current) byApp.current = true;
    setShown(true);
  }, [twoPane, identityOpen, covered, setShown]);
  useEffect(() => {
    if (twoPane || covered || !byApp.current) return;
    byApp.current = false;
    if (!dirty.current) setShown(false);
  }, [twoPane, covered, setShown]);
  useEffect(() => {
    if (shown) return;
    byApp.current = false;
    dirty.current = false;
  }, [shown]);
  return useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
}
