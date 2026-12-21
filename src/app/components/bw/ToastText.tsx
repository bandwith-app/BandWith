import React from 'react';

/**
 * A toast's words, as one node per toast (case 311). Each toast object gets
 * its own id, so the same words shown again ("Saved", "Saved"; a retry that
 * fails the same way) replace the node, and the live region around the
 * toast announces them again.
 */
const ids = new WeakMap<object, number>();
let next = 0;

export function toastIdOf(toast: object): number {
  let id = ids.get(toast);
  if (id === undefined) {
    next += 1;
    id = next;
    ids.set(toast, id);
  }
  return id;
}

export const ToastText: React.FC<{ toast: { message: string }; className?: string }> = ({ toast, className }) => (
  <span key={toastIdOf(toast)} className={className}>{toast.message}</span>
);
