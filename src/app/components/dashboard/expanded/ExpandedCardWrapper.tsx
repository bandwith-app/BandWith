import React, { useEffect } from 'react';
import { leftScroll } from '@/app/nav/leftOpen';
import { motion } from 'motion/react';
import { setStatusBarTone, toneForBackground } from '@/lib/systemBars';
import { BackButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { RailHeaderActions } from '@/lib/railActions';
import { t } from '@/lib/i18n';
import { runGuarded } from '@/lib/unsavedGuard';
import { useTitleBelow } from '@/app/components/bw/useTitleBelow';

interface CardOrigin {
  top: string;
  left: string;
  right: string;
  bottom: string;
}

interface ExpandedCardWrapperProps {
  children: React.ReactNode;
  backgroundColor: string;
  onClose: () => void;
  borderRadius?: string;
  origin?: CardOrigin;
}

export const ExpandedCardWrapper: React.FC<ExpandedCardWrapperProps> = ({
  children,
  backgroundColor,
  borderRadius = "2.5rem",
  origin = { top: '12%', left: '3%', right: '45%', bottom: '60%' },
}) => {
  // The coloured background runs under the transparent status bar: match the
  // system icons to it while the card is open.
  useEffect(() => setStatusBarTone(toneForBackground(backgroundColor)), [backgroundColor]);

  // Slower, smoother animation curves
  const expandTransition: any = {
    type: "tween",
    duration: 0.8,
    ease: [0.32, 0.72, 0, 1],
  };

  const collapseTransition: any = {
    type: "tween",
    duration: 0.5,
    ease: [0.32, 0, 0.67, 0],
  };

  return (
    <motion.div
      // iPhone Duo open: an expanded card is a hub on the leading page; what
      // it opens goes to the trailing page (Figma "Duo · 06 Quotes").
      className="bw-pane-hub fixed inset-0 z-[100] overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      {/* Card Background - starts as card shape and expands to full screen */}
      <motion.div
        className="absolute"
        style={{ 
          backgroundColor,
          willChange: 'transform, border-radius, inset',
        }}
        initial={{ 
          top: origin.top,
          left: origin.left,
          right: origin.right,
          bottom: origin.bottom,
          borderRadius,
        }}
        animate={{ 
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: '0px',
        }}
        exit={{ 
          top: origin.top,
          left: origin.left,
          right: origin.right,
          bottom: origin.bottom,
          borderRadius,
          transition: collapseTransition,
        }}
        transition={expandTransition}
      />
      
      {/* Content Container - fades in as card expands */}
      <motion.div
        {...leftScroll('card', 'page')}
        className="bw-expanded-page bw-rail-clear bw-safe-x absolute inset-0 overflow-y-auto overflow-x-hidden flex flex-col"
        style={{ 
          willChange: 'opacity',
          paddingTop: 'var(--safe-top)',
          paddingBottom: 'var(--safe-bottom)',
          paddingLeft: 'var(--safe-left)',
          paddingRight: 'var(--safe-right)',
        }}
        initial={{ 
          opacity: 0,
        }}
        animate={{ 
          opacity: 1,
        }}
        exit={{ 
          opacity: 0,
          transition: { duration: 0.2 },
        }}
        transition={{ 
          duration: 0.4,
          delay: 0.25,
        }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
};



/**
 * Figma "Top Bar" for the expanded metric screens (same as Events / Past
 * archive): back button + H2 title on one 56pt row, optional trailing
 * count/meta and actions. Sticky; it cancels the wrapper's safe-top padding
 * so the canvas runs under the status bar.
 */
export const ExpandedTopBar: React.FC<{
  title: React.ReactNode;
  onBack: () => void;
  backLabel?: string;
  /** Small trailing text/Tag next to the title (count, trend…). */
  meta?: React.ReactNode;
  /** Right-hand IconButtons. */
  actions?: React.ReactNode;
  /**
   * Duo in Laptop pose: the bar holds the Display, with this above the hinge (null: nothing to add),
   * and the page scrolls on the Deck under it. Left out: the page lays itself out.
   */
  display?: React.ReactNode;
  className?: string;
}> = ({ title, onBack, backLabel = t('Back'), meta, actions, display, className }) => {
  const { row, text, below } = useTitleBelow();
  return (
  <header
    className={cn('bw-expanded-bar sticky z-30 bg-background text-foreground px-4', className)}
    // Sticky offsets are measured inside the scroller's padding, so pin at -safe-top
    // (where the bar's flow position is) or it would slide down over the content.
    style={{ top: 'calc(-1 * var(--safe-top))', marginTop: 'calc(-1 * var(--safe-top))', paddingTop: 'var(--safe-top)' }}
  >
    <div ref={row} className={cn('max-w-[728px] w-full mx-auto flex items-center gap-x-3', below ? 'flex-wrap justify-between py-1.5 gap-y-1' : 'h-14')}>
      {/* What is being written beside the list is asked about first (HubLayout does the same). */}
      <BackButton onClick={() => runGuarded(onBack)} label={backLabel} />
      <h1 className={cn('bw-h2 min-w-0', below ? 'order-last basis-full py-1' : 'flex-1 truncate')}>
        <span ref={text} className="whitespace-nowrap">{title}</span>
      </h1>
      {/* iPhone Duo: their IconButtons move into the side rail. */}
      <RailHeaderActions>
        {meta != null && <span className="shrink-0 flex items-center">{meta}</span>}
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </RailHeaderActions>
    </div>
    {display}
  </header>
  );
};
