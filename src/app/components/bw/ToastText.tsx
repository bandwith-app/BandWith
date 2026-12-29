import React from 'react';
import type { SaveToast } from '@/app/hooks/useSaveToast';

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

/** What a toast lets you do: one button, or two one above the other, so its words keep their width. */
export const ToastActions: React.FC<{ toast: Pick<SaveToast, 'action' | 'more'>; close: () => void }> = ({ toast, close }) =>
  !toast.action && !toast.more ? null : (
    <div data-toast-buttons="" className="flex flex-col items-stretch gap-3 shrink-0 max-w-[50%]">
      {[toast.action, toast.more].map((a) => a && (
        <button
          key={a.label}
          onClick={(e) => {
            e.stopPropagation();
            close();
            void a.onClick();
          }}
          className="relative min-h-8 px-3 py-1 [overflow-wrap:break-word] after:absolute after:-inset-1.5 after:content-[''] rounded-[16px] bg-white/20 hover:bg-white/30 active:scale-[0.97] text-white bw-button-sm transition-[transform,background-color]"
        >
          {a.label}
        </button>
      ))}
    </div>
  );
