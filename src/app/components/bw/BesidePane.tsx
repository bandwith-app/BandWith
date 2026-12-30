import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { cn } from '@/app/components/ui/utils';
import { useSystemBack, takeBackMark } from '@/lib/backStack';
import { useFocusTrap } from '@/lib/focusTrap';
import { runGuarded } from '@/lib/unsavedGuard';
import { paneMotion, waitsUnder } from '@/lib/restingPane';
import { PageAction } from './PageAction';
import { PaneBack } from './PaneHead';

interface Props {
  label: string;
  /** Its PaneHead. */
  head: React.ReactNode;
  children: React.ReactNode;
  /** Its bar at the foot (PageAction): the page's main button goes in it. */
  foot?: (el: HTMLElement | null) => void;
  testId?: string;
  /** On one column (a phone, an upright tablet) it is a page over its list: Back, Escape and Android Back close it. */
  onClose?: () => void;
  /** A gig or a chat opened since is in front of it (useHubWaits). */
  waits?: boolean;
}

const Body: React.FC<Pick<Props, 'children' | 'foot'>> = ({ children, foot }) => (
  <div className={cn('w-full max-w-2xl mx-auto px-4 pt-3 flex flex-col gap-4', foot && 'flex-1')} style={{ paddingBottom: foot ? undefined : 'calc(var(--safe-bottom, 0px) + 32px)' }}>
    {children}
    {foot && <PageAction ref={foot} />}
  </div>
);

/** The page over its list, on one column. */
const Over: React.FC<Props & { onClose: () => void }> = ({ label, head, children, foot, testId, onClose, waits = false }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useFocusTrap(ref, !waits);
  // Only what was opened on this page is asked about as it closes: what is typed under it stays where it is.
  const [mark] = useState(takeBackMark);
  const close = () => runGuarded(onClose, undefined, undefined, mark);
  useSystemBack(!waits, () => {
    close();
    return true;
  });
  return (
    <motion.div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-testid={testId}
      {...paneMotion(false)}
      {...waitsUnder(waits)}
      // The Duo as a laptop: its header holds the Display, what is read and typed lies on the Deck (bw-fold-form).
      className="bw-pane-detail bw-fold-form fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden outline-none"
      style={{ overscrollBehavior: 'contain' }}
    >
      <PaneBack.Provider value={close}>{head}</PaneBack.Provider>
      <Body foot={foot}>{children}</Body>
    </motion.div>
  );
};

/**
 * The page of what is picked in a hub page's list, or a part of the page that stands beside it (the next gig's
 * kit): on two columns it is the right one, always there, nothing to close (HubLayout, restingPane.ts); on one
 * column it is a page over the list (`onClose`).
 */
export const BesidePane: React.FC<Props> = (props) =>
  createPortal(
    props.onClose ? (
      <Over {...props} onClose={props.onClose} />
    ) : (
      <div
        role="region"
        aria-label={props.label}
        data-bw-beside=""
        data-testid={props.testId}
        className="bw-pane-detail fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
        style={{ overscrollBehavior: 'contain' }}
      >
        {props.head}
        <Body foot={props.foot}>{props.children}</Body>
      </div>
    ),
    document.body,
  );
