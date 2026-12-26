import React from 'react';

const FIELDS = 'input, textarea, select';
const nameOf = (el: HTMLElement) => el.getAttribute('aria-label') || (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || '';

/**
 * A tablet turned, a foldable opened: the parts are laid out again, and the
 * field being written in is another one. The cursor goes back into it, where
 * it was. `reveal`: opens what a phone keeps closed, when the field is in there.
 */
export function useKeptFocus(root: React.RefObject<HTMLElement | null>, layout: unknown, reveal: () => void): void {
  const last = React.useRef<{ name: string; at: [number, number] | null } | null>(null);
  React.useEffect(() => {
    const el = root.current;
    if (!el) return;
    const see = () => {
      const on = document.activeElement as HTMLInputElement | null;
      if (!on || !el.contains(on)) return;
      if (!on.matches(FIELDS)) return void (last.current = null);
      let at: [number, number] | null = null;
      try {
        // Only text fields have a cursor to read.
        if (on.selectionStart != null) at = [on.selectionStart, on.selectionEnd ?? on.selectionStart];
      } catch {
        at = null;
      }
      last.current = { name: nameOf(on), at };
    };
    // Left by a tap elsewhere: nothing to go back to. Its field removed with the layout sends no such tap.
    const left = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.(FIELDS)) last.current = null;
    };
    for (const x of ['focusin', 'input', 'keyup', 'click']) el.addEventListener(x, see);
    document.addEventListener('pointerdown', left, true);
    return () => {
      for (const x of ['focusin', 'input', 'keyup', 'click']) el.removeEventListener(x, see);
      document.removeEventListener('pointerdown', left, true);
    };
  }, [root]);

  const was = React.useRef(layout);
  React.useEffect(() => {
    if (was.current === layout) return;
    was.current = layout;
    const to = last.current;
    const el = root.current;
    if (!to?.name || !el || el.contains(document.activeElement)) return;
    const back = () => {
      const field = [...el.querySelectorAll<HTMLInputElement>(FIELDS)].find((x) => nameOf(x) === to.name);
      if (!field) return false;
      field.focus();
      if (to.at) field.setSelectionRange(...to.at);
      // Its focus came before its cursor: turned back again, this is where it was.
      last.current = to;
      field.scrollIntoView?.({ block: 'nearest' });
      return true;
    };
    if (back()) return;
    reveal();
    const id = window.setTimeout(back, 0);
    return () => window.clearTimeout(id);
  }, [layout]); // eslint-disable-line react-hooks/exhaustive-deps -- when the layout changes
}
