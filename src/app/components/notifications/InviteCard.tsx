import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useFocusTrap } from '@/lib/focusTrap';
import { useSystemBack } from '@/lib/backStack';
import { useStageBusy } from '@/lib/onStage';
import { RailCover } from '@/lib/railActions';

interface InviteCardProps {
  open: boolean;
  /**
   * Asked for now (a link tapped, its notice opened): in front of whatever page or sheet is open,
   * until it is closed, and the person is back where they were. False: it came by itself, a card
   * over Home that takes nothing away.
   */
  front: boolean;
  labelledBy: string;
  /** Back and Escape, on a card in front; `alwaysBack` on one that isn't, too. */
  onBack: () => void;
  alwaysBack?: boolean;
  /** Another notification tapped while it is in front: it gives way, what was tapped is what's in front. */
  onElsewhere: () => void;
  /** One that may have come by itself (lib/autoOpen reads the mark). */
  auto?: boolean;
  /** Another invite's card is another card. */
  cardKey: string;
  children: React.ReactNode;
}

const BOX = 'bg-sheet text-sheet-foreground p-5 flex flex-col gap-4 outline-none';

/** The card of a band invite, for both kinds of answer (InviteLinkNotice, PendingInvitesPrompt). */
export function InviteCard({ open: wanted, front, labelledBy, onBack, alwaysBack, onElsewhere, auto, cardKey, children }: InviteCardProps) {
  // On stage it waits, and comes by itself on the way out: not drawn, no focus moved, Back left alone.
  const busy = useStageBusy();
  const open = wanted && !busy;
  const ref = useRef<HTMLElement>(null);
  useFocusTrap(ref, open && front);
  // `always`: it is drawn over every page, so it is asked first whatever is open beneath.
  useSystemBack(open && (front || !!alwaysBack), onBack, { always: true });
  const elsewhere = useRef(onElsewhere);
  elsewhere.current = onElsewhere;
  useEffect(() => {
    if (!open || !front) return;
    const give = (e: Event) => {
      const screen = (e as CustomEvent<{ screen?: string } | null>).detail?.screen;
      if (screen && screen !== 'invites') elsewhere.current();
    };
    window.addEventListener('push-navigate', give);
    return () => window.removeEventListener('push-navigate', give);
  }, [open, front]);

  const card = (
    <AnimatePresence>
      {open && front && (
        <motion.div
          key={`${cardKey}:scrim`}
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onBack}
          className="bw-rail-sheet fixed inset-0 z-[240] bg-black/60"
        />
      )}
      {open && front && <RailCover key={`${cardKey}:rail`} sheet />}
      {open && (
        <motion.section
          key={cardKey}
          ref={ref}
          tabIndex={-1}
          role="dialog"
          aria-modal={front}
          aria-labelledby={labelledBy}
          data-bw-auto={auto ? '' : undefined}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
          className={
            front
              ? `bw-rail-sheet bw-sheet-card fixed left-4 right-4 z-[241] mx-auto max-w-md max-h-[80dvh] overflow-y-auto rounded-[24px] ${BOX}`
              : `bw-pane-float bw-tab-float fixed left-4 right-4 bw-status-clear-inset z-[65] mx-auto max-w-md rounded-[24px] ${BOX}`
          }
          style={{ bottom: front ? 'calc(var(--safe-bottom) + 16px)' : 'calc(var(--safe-bottom) + 96px)' }}
        >
          {children}
        </motion.section>
      )}
    </AnimatePresence>
  );
  // On <body> when in front: a page's own stacking can't put anything over it.
  return front && typeof document !== 'undefined' ? createPortal(card, document.body) : card;
}
