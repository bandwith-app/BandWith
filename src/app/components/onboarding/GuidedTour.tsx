import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, BookOpen, X } from '@/app/components/icons';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { AcademySheet } from '@/app/components/academy/AcademySheet';
import { useT } from '@/lib/i18n';
import type { AcademyTarget } from '@/lib/academy';
import { useSystemBack } from '@/lib/backStack';
import { useDeviceRegions } from '@/lib/deviceRegions';
import {
  closeTour,
  finishTour,
  placeTourCard,
  readTourProgress,
  saveTourStep,
  tourSteps,
  type Insets,
  type Placement,
  type Rect,
  type TourActionKind,
  type TourRole,
} from '@/lib/guidedTour';
import { watchSize } from '@/lib/watchSize';

/**
 * First-run guided tour: a small card next to a real control (the tab bar,
 * +, the Duo rail, Deputy gigs), with a ring around that control. It never
 * covers the screen: everything around it keeps working, and tapping the
 * ringed control counts as "Next". While something the person opened or was
 * sent to is on screen (a page, a sheet, an invite) the tour waits, and comes
 * back when it closes. Back / Escape steps
 * back, then closes. Skip and X keep the step: the tour comes back there on
 * the next launch (or from Settings) until every step has been seen.
 * Steps, progress and placement: src/lib/guidedTour.ts.
 */

const CARD_W = 340;
const POLL_MS = 250;

/** The first visible element for `data-tour="anchor"`. */
function findAnchor(anchor: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${anchor}"]`);
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) continue;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    return el;
  }
  return null;
}

const toRect = (r: DOMRect): Rect => ({ x: r.left, y: r.top, w: r.width, h: r.height });

/**
 * What the tour waits for: any page, sheet, dialog or card asking something (an invite's is not modal).
 * Not what the app shows by itself beside a list (restingPane.ts).
 */
const OPENED = '[aria-modal="true"], [role="dialog"], [role="alertdialog"], [data-modal-open="true"], .bw-pane-hub, .bw-pane-detail:not([data-bw-beside="resting"])';
function otherLayerOpen(): boolean {
  for (const el of document.querySelectorAll<HTMLElement>(OPENED)) {
    if (el.closest('[data-guided-tour]')) continue;
    if (el.getClientRects().length) return true;
  }
  return false;
}

export function readInsets(): Insets {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => parseFloat(cs.getPropertyValue(name)) || 0;
  return { top: v('--safe-top'), right: v('--safe-right'), bottom: v('--safe-bottom'), left: v('--safe-left') };
}

const same = (a: Rect | null, b: Rect | null) =>
  a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

interface Geometry {
  anchor: Rect | null;
  bar: Rect | null;
  paused: boolean;
}

/** Where the step's control is now (layouts move: postures, scrolling, bars hiding). */
function useAnchorGeometry(anchor: string): [Geometry, React.RefObject<HTMLElement | null>] {
  // Paused from the first render when another layer is still on screen (Settings
  // sliding away after Show the tour again): the card never flashes under it.
  const [geo, setGeo] = useState<Geometry>(() => ({ anchor: null, bar: null, paused: otherLayerOpen() }));
  const elRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const el = findAnchor(anchor);
      elRef.current = el;
      const next: Geometry = {
        anchor: el ? toRect(el.getBoundingClientRect()) : null,
        bar: el ? (() => {
          const r = el.closest<HTMLElement>('[data-tour-bar]')?.getBoundingClientRect();
          return r && r.width >= 1 && r.height >= 1 ? toRect(r) : null;
        })() : null,
        paused: otherLayerOpen(),
      };
      setGeo((prev) => (same(prev.anchor, next.anchor) && same(prev.bar, next.bar) && prev.paused === next.paused ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    const timer = window.setInterval(schedule, POLL_MS);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('bwlayout', schedule);
    return () => {
      window.clearInterval(timer);
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('bwlayout', schedule);
    };
  }, [anchor]);
  return [geo, elRef];
}

export const GuidedTour: React.FC<{
  role: TourRole;
  onClose: () => void;
  /** The last step's button (create the first gig, open my gigs…). */
  onAction?: (kind: TourActionKind) => void;
  /** A page they opened is over the tab: the card waits, and is back at the same step (walk 3-S3). */
  away?: boolean;
}> = ({ role, onClose, onAction, away }) => {
  const t = useT();
  const reduce = useReducedMotion();
  const steps = tourSteps(role, t);
  const [current, setCurrent] = useState(() => readTourProgress(role, steps.length).step);
  const [academy, setAcademy] = useState<AcademyTarget | undefined>(undefined);
  const step = steps[current];
  const isLast = current === steps.length - 1;
  const [geo, anchorEl] = useAnchorGeometry(step.anchor);
  const { division } = useDeviceRegions();
  const cardRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [cardH, setCardH] = useState(220);
  const visible = !away && !geo.paused && academy === undefined;

  // Furthest step seen: once the last one was on screen, closing ends the tour.
  const seen = useRef(current);
  seen.current = Math.max(seen.current, current);
  useEffect(() => saveTourStep(role, current), [role, current]);

  /** Skip / X / Back on the first step: kept for later unless every step was seen. */
  const close = useCallback(() => {
    if (seen.current >= steps.length - 1) finishTour(role);
    else closeTour(role, current, steps.length);
    onClose();
  }, [role, current, steps.length, onClose]);

  /** Seen to the end (Done, the last action, the last control tapped). */
  const finish = useCallback(() => {
    finishTour(role);
    onClose();
  }, [role, onClose]);

  const next = useCallback(() => {
    if (isLast) finish();
    else setCurrent((n) => Math.min(n + 1, steps.length - 1));
  }, [isLast, finish, steps.length]);

  // Back / Escape: one step back, then out. Not while another layer is on
  // top: that layer's own Back comes first.
  useSystemBack(visible, () => {
    if (current > 0) setCurrent((n) => n - 1);
    else close();
    return true;
    // Drawn over every page: asked even when a page opened after it (Home's
    // next gig beside it on wide screens); later layers still come first.
  }, { always: true });

  // Tapping the ringed control is the step done: the app reacts as usual
  // (opens Calendar, the create menu…) and the tour moves on. Only with the card
  // on screen: Home tapped on the way back from a page is not the step done.
  useEffect(() => {
    if (!visible) return;
    const onClick = (e: MouseEvent) => {
      const el = anchorEl.current;
      if (!el || !(e.target instanceof Node) || !el.contains(e.target)) return;
      window.setTimeout(next, 0);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [anchorEl, next, visible]);

  // The card's natural height, for the placement.
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const measure = () => setCardH(Math.ceil(el.scrollHeight));
    return watchSize(el.firstElementChild ?? el, measure);
  }, [current, visible]);

  // Focus follows the step, for keyboards and screen readers; back where it was at the end.
  // (Not after the last step's action: focus belongs to what it opened.)
  const keepFocus = useRef(false);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (!keepFocus.current && before && document.contains(before)) before.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (visible) titleRef.current?.focus({ preventScroll: true });
  }, [current, visible]);

  if (!visible) {
    return <AcademySheet target={academy} onClose={() => setAcademy(undefined)} />;
  }

  const place: Placement = placeTourCard({
    viewport: { w: window.innerWidth, h: window.innerHeight },
    insets: readInsets(),
    anchor: geo.anchor,
    bar: geo.bar,
    fold: division,
    card: { w: CARD_W, h: cardH },
  });

  const ring = geo.anchor && (() => {
    const pad = 6;
    const a = geo.anchor;
    const round = Math.max(a.w, a.h) <= 64;
    return { x: a.x - pad, y: a.y - pad, w: a.w + 2 * pad, h: a.h + 2 * pad, radius: round ? 9999 : 18 };
  })();

  const titleId = `guided-tour-title-${role}`;
  const bodyId = `guided-tour-body-${role}`;

  return createPortal(
    <div data-guided-tour={role} className="fixed inset-0 z-[200] pointer-events-none">
      {ring && (
        <motion.div
          aria-hidden
          className="absolute"
          style={{
            left: ring.x,
            top: ring.y,
            width: ring.w,
            height: ring.h,
            borderRadius: ring.radius,
            // Lime ring with a dark edge: it reads on light and dark screens.
            boxShadow: '0 0 0 3px var(--accent), 0 0 0 5px rgba(0,0,0,0.55)',
          }}
          animate={reduce ? undefined : { scale: [1, 1.08, 1] }}
          transition={reduce ? undefined : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <motion.div
        key={current}
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-tour-side={place.side}
        initial={reduce ? false : { opacity: 0, y: place.side === 'below' ? -6 : 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduce ? 0 : 0.18 }}
        className={cn(
          'dark absolute pointer-events-auto overflow-y-auto overscroll-contain',
          'bg-sheet text-sheet-foreground rounded-[20px] shadow-[0_12px_32px_rgba(0,0,0,0.24)]',
        )}
        style={{ left: place.x, top: place.y, width: place.w, maxHeight: place.h }}
      >
        {/* Larger text: a little less at the sides, so Later and Next stay on one line at 320 and Next is in sight. */}
        <div className="p-5 [.bw-large-text_&]:p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <Selector className="bg-accent text-accent-foreground">
              {t('Step {step} of {total}', { step: current + 1, total: steps.length })}
            </Selector>
            <button
              type="button"
              onClick={close}
              aria-label={t('Close tour')}
              className="shrink-0 -m-1 p-1 rounded-full active:scale-[var(--press-scale,0.97)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              <span className="flex items-center justify-center w-9 h-9 rounded-full border-[1.5px] border-foreground text-foreground">
                <X className="w-4 h-4" strokeWidth={2} />
              </span>
            </button>
          </div>

          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="bw-h3 text-foreground outline-none">
            {step.title}
          </h2>
          <p id={bodyId} className="bw-body-md text-muted-foreground">
            {step.body}
          </p>

          <button
            type="button"
            onClick={() => setAcademy({ article: step.article })}
            className="self-start flex items-center gap-2 min-h-[32px] bw-label-sm text-accent underline underline-offset-4 active:opacity-70"
          >
            <BookOpen className="w-4 h-4" aria-hidden />
            {t('Learn more in the Academy')}
          </button>

          {/* Footer: Skip / Back on the left, Next on the right. The last
              step leads with its action at full width. */}
          {isLast && step.action ? (
            <div className="flex flex-col gap-2 pt-1">
              <PillButton
                size="md"
                icon={<ArrowUpRight className="w-4 h-4" aria-hidden />}
                onClick={() => {
                  const kind = step.action!.kind;
                  keepFocus.current = true;
                  finish();
                  onAction?.(kind);
                }}
              >
                {step.action.label}
              </PillButton>
              <div className="flex items-center justify-between gap-2">
                <PillButton variant="ghost" size="md" fullWidth={false} className="-ml-4" onClick={() => setCurrent((n) => n - 1)}>
                  {t('Back')}
                </PillButton>
                <PillButton variant="ghost" size="md" fullWidth={false} className="-mr-4" onClick={finish}>
                  {t('Done')}
                </PillButton>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-1">
              {/* UX audit A-18: "Later", because it is: back at the same step next launch (src/lib/guidedTour.ts). */}
              <PillButton variant="ghost" size="md" fullWidth={false} className="-ml-4" onClick={close}>
                {t('Later')}
              </PillButton>
              <div className="flex items-center gap-2">
                {current > 0 && (
                  <PillButton variant="outline" size="md" fullWidth={false} onClick={() => setCurrent((n) => n - 1)}>
                    {t('Back')}
                  </PillButton>
                )}
                <PillButton size="md" fullWidth={false} onClick={next}>
                  {t('Next')}
                </PillButton>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>,
    document.body,
  );
};

export default GuidedTour;
