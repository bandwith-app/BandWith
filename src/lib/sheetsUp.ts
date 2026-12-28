import { useEffect } from 'react';

/** The bottom sheets on screen: what floats over the page (the app's message) steps aside for them (B7). */
let up = 0;
const listeners = new Set<(up: number) => void>();
const tell = () => listeners.forEach((l) => l(up));

export function useSheetUp(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    up += 1;
    tell();
    return () => {
      up -= 1;
      tell();
    };
  }, [open]);
}

/** Told how many are up each time one opens or closes. */
export function onSheetsUp(listener: (up: number) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
