import React from 'react';
import { createPortal } from 'react-dom';
import { motion, useIsPresent } from 'motion/react';
import { ArrowUpRight, ChevronRight, X } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import type { Notification } from '@/lib/services/notifications';
import { springs } from '@/styles/motion';
import { useT } from '@/lib/i18n';
import { useFocusTrap } from '@/lib/focusTrap';
import { useSystemBack } from '@/lib/backStack';
import { FINANCE_ATTENTION_MAX_ROWS, financeAttentionView } from '@/lib/financeAttention';

interface FinanceAttentionPopupProps {
  /** Newest first; one card for one, a short list for more. */
  items: Notification[];
  onOpen: (n: Notification) => void;
  onLater: () => void;
}

/**
 * Money news for an admin, once (partner feedback 12-02, #1): "Pinuccio
 * accepted the quote · €302.50" sat in the inbox among "opened the quote"
 * rows. On the next open of the app it comes up on its own: what happened,
 * the amount, and the next step. Several at once: one card that lists them.
 *
 * Same family as the urgent pop-up (lime card under the status bar, modal
 * alert dialog, Back and Escape close it), on <body> so no hub or Duo pane
 * clips it. AuthenticatedApp shows it only when no urgent pop-up, RSVP or
 * poll sheet, tour or other layer is up, and never while the person types.
 */
export const FinanceAttentionPopup: React.FC<FinanceAttentionPopupProps> = ({ items, onOpen: open, onLater: later }) => {
  const t = useT();
  const present = useIsPresent();
  const onOpen = (n: Notification) => {
    if (present) open(n);
  };
  const onLater = () => {
    if (present) later();
  };
  const leaving: React.CSSProperties | undefined = present ? undefined : { pointerEvents: 'none' };
  const cardRef = React.useRef<HTMLDivElement | null>(null);
  const titleId = React.useId();
  useFocusTrap(cardRef, true, { rail: false });
  useSystemBack(true, onLater);

  const single = items.length === 1;
  const first = financeAttentionView(items[0]);
  const rows = items.slice(0, FINANCE_ATTENTION_MAX_ROWS);
  const more = items.length - rows.length;

  const laterButton = (
    <button
      type="button"
      onClick={onLater}
      className="h-11 px-4 -mb-1 self-center rounded-full bw-label-md text-accent-foreground cursor-pointer active:scale-95 transition-transform"
    >
      {t('Later')}
    </button>
  );

  return createPortal(
    <>
      <motion.div
        aria-hidden
        data-bw-urgent-backdrop=""
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onLater}
        className="bw-pane-dialog fixed inset-0 z-[182] bg-black/80"
        style={leaving}
      />
      <motion.div
        ref={cardRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-bw-urgent=""
        data-testid="finance-attention"
        tabIndex={-1}
        initial={{ opacity: 0, y: -24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -24, scale: 0.97 }}
        transition={springs.snappy}
        className="bw-pane-float outline-none bg-accent text-accent-foreground fixed left-4 right-4 bw-status-clear-inset mx-auto max-w-[420px] z-[183] rounded-[24px] p-5 flex flex-col gap-3 select-none max-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-24px)] overflow-y-auto"
        style={{ top: 'calc(var(--safe-top) + 4px)', ...leaving }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex-1 min-w-0 bw-label-xs truncate">
            {single ? first.eyebrow : t('{count} MONEY UPDATES', { count: items.length })}
          </span>
          <button
            type="button"
            onClick={onLater}
            aria-label={t('Close')}
            className="-m-3 w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {single ? (
          <>
            <div className="flex flex-col gap-1 min-w-0">
              <span id={titleId} className="bw-h3 [overflow-wrap:anywhere] line-clamp-2">
                {first.headline}
              </span>
              {first.amount && <span className="bw-display bw-num [overflow-wrap:anywhere]">{first.amount}</span>}
              {first.context && <span className="bw-body-md truncate">{first.context}</span>}
            </div>
            <PillButton
              variant="white"
              size="md"
              onClick={() => onOpen(items[0])}
              className="mt-1"
              trailingIcon={<ArrowUpRight className="w-[18px] h-[18px]" />}
            >
              {first.cta}
            </PillButton>
            {laterButton}
          </>
        ) : (
          <>
            <span id={titleId} className="bw-h3">
              {t('While you were away')}
            </span>
            <ul className="flex flex-col gap-2 min-w-0">
              {rows.map((n) => {
                const v = financeAttentionView(n);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(n)}
                      aria-label={[v.headline, v.amount, v.context, v.cta].filter(Boolean).join(' · ')}
                      className="w-full min-h-[56px] rounded-2xl bg-white/45 dark:bg-black/10 px-3.5 py-2.5 flex items-center gap-3 text-left cursor-pointer active:scale-[0.98] transition-transform"
                    >
                      <span className="flex-1 min-w-0 flex flex-col">
                        <span className="bw-label-md truncate">{v.headline}</span>
                        {v.context && <span className="bw-body-sm truncate opacity-75">{v.context}</span>}
                      </span>
                      {v.amount && <span className="bw-label-md bw-num shrink-0">{v.amount}</span>}
                      <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
            {more > 0 && <span className="bw-body-sm">{t('+{count} more in your inbox', { count: more })}</span>}
            {laterButton}
          </>
        )}
      </motion.div>
    </>,
    document.body,
  );
};
