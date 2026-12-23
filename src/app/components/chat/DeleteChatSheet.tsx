import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { EyeOff, Loader2, Trash2 } from '@/app/components/icons';
import { RailCover } from '@/lib/railActions';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';

/**
 * Bottom-sheet confirmation for removing a chat from the list. Lives at the
 * bottom so it never sits under the front camera (iPhone Duo, notch, island).
 */
export const DeleteChatSheet: React.FC<{
  open: boolean;
  chatName?: string;
  deleting?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** Other deletions reuse the sheet with their own wording. */
  title?: string;
  body?: string;
  confirmLabel?: string;
  /** The last attempt failed (offline): said in the sheet, which stays open. */
  error?: string;
  /** 'neutral': nothing is erased (Remove from my list), so no red button. */
  tone?: 'danger' | 'neutral';
  confirmIcon?: React.ReactNode;
  /** The way out's own word ("Keep" a kit), instead of Cancel. */
  cancelLabel?: string;
  /** Below the text: what it touches, listed (the gigs that use a kit). */
  children?: React.ReactNode;
}> = ({ open, chatName, deleting, onCancel, onConfirm, title, body, confirmLabel, error, tone = 'danger', confirmIcon, cancelLabel, children }) => {
  const t = useT();
  const drag = useSheetDrag(onCancel);
  // Android Back and Escape cancel, not close the chat beneath.
  useSystemBack(open, onCancel);
  // The keyboard and screen readers stay in the question, and go back to what asked it.
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef, open);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <React.Fragment key="delete-chat">
          <RailCover sheet />
          <motion.div
            key="delete-chat-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="bw-rail-sheet fixed inset-0 z-[200] bg-black/60"
          />
          <motion.div
            key="delete-chat-sheet"
            ref={sheetRef}
            tabIndex={-1}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-chat-title"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 360 }}
            {...drag.sheet}
            onPointerDown={drag.handle.onPointerDown}
            className="bw-rail-sheet bw-sheet-card touch-none outline-none fixed bottom-0 left-0 right-0 z-[201] bg-sheet text-sheet-foreground rounded-t-[32px] sm:rounded-[32px] px-5 pt-3 sm:max-w-lg sm:mx-auto sm:bottom-6 flex flex-col gap-4"
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
          >
            <span className="bw-grabber mx-auto w-10 h-[5px] rounded-full bg-sheet-foreground/85" aria-hidden />
            <div className="flex flex-col gap-1">
              <span id="delete-chat-title" className="bw-label-md [overflow-wrap:anywhere]">
                {title ?? (chatName ? t('Delete chat with {name}?', { name: chatName }) : t('Delete this chat?'))}
              </span>
              <span className="bw-body-sm text-sheet-foreground/70">
                {body ??
                  (chatName
                    ? t('Every message is deleted for good, for both of you. This can\'t be undone.')
                    : t('Your messages are deleted for good, for everyone. The chat leaves your list until a new message arrives. It can\'t be undone.'))}
              </span>
            </div>
            {children}
            {error && (
              <p role="alert" className="bw-label-sm text-sheet-foreground">
                {error}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-12 rounded-full border border-sheet-foreground/25 bw-button-sm"
              >
                {cancelLabel ?? t('Cancel')}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={deleting}
                className={
                  tone === 'neutral'
                    ? 'flex items-center justify-center gap-2 min-h-12 rounded-full bg-sheet-foreground text-sheet bw-button-sm disabled:opacity-60'
                    : 'flex items-center justify-center gap-2 min-h-12 rounded-full bg-destructive-solid text-white bw-button-sm disabled:opacity-60'
                }
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : confirmIcon ?? <Trash2 className="w-4 h-4" aria-hidden />}
                {confirmLabel ?? t('Delete')}
              </button>
            </div>
          </motion.div>
        </React.Fragment>
      )}
    </AnimatePresence>,
    document.body
  );
};

/**
 * "Remove from my list" (UX audit 12-15 · B-2): the chat leaves my list,
 * everyone else keeps every message, and it comes back if someone writes.
 * Nothing is erased, so the button is not red.
 */
export const RemoveChatSheet: React.FC<{
  open: boolean;
  chatName?: string;
  removing?: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, chatName, removing, error, onCancel, onConfirm }) => {
  const t = useT();
  return (
    <DeleteChatSheet
      open={open}
      deleting={removing}
      error={error}
      onCancel={onCancel}
      onConfirm={onConfirm}
      tone="neutral"
      confirmIcon={<EyeOff className="w-4 h-4" aria-hidden />}
      title={chatName ? t('Remove {name} from your list?', { name: chatName }) : t('Remove this chat from your list?')}
      body={t('Everyone else keeps every message. The chat comes back if someone writes, with the new messages only.')}
      confirmLabel={t('Remove')}
    />
  );
};
