/**
 * A small menu, on <body> and placed by its button (release gate 12-03,
 * D2). Inside the list it shared the list's stacking context: opening upward
 * near the end of Contracts & docs, its first items (View, Download PDF) sat
 * under the page title and could not be tapped. Here nothing in the page can
 * cover it, and it never leaves the screen:
 * - under the button when it fits, else above it, else beside it, else on the
 *   roomier side, scrolling: never over its own button (gate 2); in Laptop
 *   pose, on the button's half only (never across the fold);
 * - taller than the screen, it scrolls;
 * - it follows its button when the page scrolls, and closes once the button
 *   leaves the screen; a tap outside closes it, and only that (gate 2, N1).
 * Stays under the confirm sheets (z-170) and the Duo rail (z-190). Its button
 * points at it (aria-controls={id}): a focus trap counts it in the button's layer.
 *
 * Paint (gate 12-03, round 2): Android WebView drew a copy of the last item
 * under the menu's box while the menu was its own compositor layer (a scale
 * animation, a scroller even when everything fit). It only fades now, and is
 * a scroller only when the screen is too short for it.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { cn } from '@/app/components/ui/utils';
import { Loader2, MoreHorizontal } from '@/app/components/icons';
import { getPosture, type FoldBands } from '@/lib/posture';
import { OptionsSheet } from './Sheets';
import { useLockOk } from '@/lib/liveLockLayer';

/** Space kept free at the top (status bar) and the bottom (home indicator, tab bar). */
const EDGE = 8;
const GAP = 4;

export interface MenuPlace {
  top: number;
  right: number;
  maxHeight: number;
  up: boolean;
}

/** The part of the screen a menu may use, top and bottom edges in px. */
export interface MenuArea {
  top: number;
  bottom: number;
}

/**
 * Where a menu `height` px tall (and `width` px wide) goes for a button at `anchor`, inside
 * `area`, on a screen `vw` wide. It never covers its own button (release gate 2: on the
 * Duo's Deck it rested over its "…", and a second tap on "…" landed on one of its items):
 * under the button, else above it, else beside it (left of it, whole), else on the roomier
 * side of it, scrolling.
 */
export function placeMenu(
  anchor: { top: number; bottom: number; right: number; left?: number },
  height: number,
  vw: number,
  area: MenuArea,
  width = 0,
): MenuPlace {
  const minTop = area.top + EDGE;
  const maxBottom = area.bottom - EDGE;
  // Level with the button's right edge, unless that puts a menu wider than its button off the left of the screen.
  const right = Math.max(EDGE, Math.min(vw - anchor.right, vw - width - EDGE));
  const below = maxBottom - (anchor.bottom + GAP);
  const above = anchor.top - GAP - minTop;
  if (height <= below) return { top: anchor.bottom + GAP, right, maxHeight: below, up: false };
  if (height <= above) return { top: anchor.top - GAP - height, right, maxHeight: above, up: true };
  const room = Math.max(0, maxBottom - minTop);
  // Beside it: its right edge just left of the button, level with it as far as the area allows.
  const left = anchor.left ?? anchor.right;
  if (width > 0 && height <= room && width <= left - GAP - EDGE) {
    const top = Math.min(Math.max(anchor.top, minTop), maxBottom - height);
    return { top, right: vw - left + GAP, maxHeight: room, up: false };
  }
  // On the roomier side, scrolling.
  if (below >= above) return { top: anchor.bottom + GAP, right, maxHeight: Math.max(0, below), up: false };
  const h = Math.max(0, above);
  return { top: anchor.top - GAP - h, right, maxHeight: h, up: true };
}

/**
 * The area for a menu opened from `anchor`: the screen inside its safe
 * insets; in Laptop pose only the half the button is on (nothing on the fold).
 */
export function menuArea(anchor: { top: number; bottom: number }, vh: number, safeTop: number, safeBottom: number, bands: FoldBands | null): MenuArea {
  const screen = { top: safeTop, bottom: vh - safeBottom };
  if (!bands) return screen;
  const mid = (anchor.top + anchor.bottom) / 2;
  return mid < bands.displayH ? { top: screen.top, bottom: bands.displayH } : { top: bands.deckTop, bottom: screen.bottom };
}

/** A CSS length variable (`--safe-top` is a calc of env() values) resolved to px. */
export const insetPx = (name: string) => {
  if (typeof document === 'undefined') return 0;
  const probe = document.createElement('div');
  probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;height:var(${name}, 0px)`;
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return Number.isFinite(h) ? h : 0;
};

export const AnchoredMenu: React.FC<{
  /** The menu's id: the button that opens it says aria-controls={id}. */
  id?: string;
  /** What its choices are about, read out first. */
  label?: string;
  /** The button that opened the menu. */
  anchor: HTMLElement | null;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}> = ({ id, label, anchor, onClose, className, children }) => {
  const lockOk = useLockOk();
  const ref = React.useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = React.useState<(MenuPlace & { scrolls: boolean }) | null>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  // Placed by its button now, and again whenever the page scrolls or resizes.
  const measure = React.useCallback(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const r = anchor.getBoundingClientRect();
    // The button scrolled off screen (or went away): the menu goes with it.
    if (!anchor.isConnected || r.bottom < 0 || r.top > window.innerHeight) {
      closeRef.current();
      return;
    }
    const { posture, bands } = getPosture();
    const area = menuArea(r, window.innerHeight, insetPx('--safe-top'), insetPx('--safe-bottom'), posture === 'tabletop' ? bands : null);
    // The whole menu's height, even while it is capped and scrolls.
    const natural = el.scrollHeight + (el.offsetHeight - el.clientHeight);
    const p = placeMenu(r, natural, window.innerWidth, area, el.offsetWidth);
    setPlace({ ...p, scrolls: natural > p.maxHeight });
  }, [anchor]);

  React.useLayoutEffect(measure, [measure]);

  React.useEffect(() => {
    let frame = 0;
    const follow = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [measure]);

  // Its choice in force, or its first, has the focus as soon as the menu is seen: until then (a frame or two
  // after it has its place) nothing in it can take it.
  React.useEffect(() => {
    let [frame, tries] = [0, 0];
    const enter = () => {
      const el = ref.current;
      if (!el || el.contains(document.activeElement)) return;
      (el.querySelector<HTMLElement>('[aria-checked="true"]') ?? el.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)'))?.focus({ preventScroll: true });
      if (!el.contains(document.activeElement) && (tries += 1) < 20) frame = requestAnimationFrame(enter);
    };
    enter();
    return () => cancelAnimationFrame(frame);
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      {/* A tap anywhere else closes the menu (and does nothing else). It closes on the tap's
          click, not its pointerdown: gone at pointerdown, the click that follows a touch landed
          on what was under the finger ("…" again reopened the menu, gate 2 N1). */}
      {/* z 192: over the Duo's floating bar (190) and its search field (191), under dialogs (200+).
          Beside its button on the Deck a menu reaches under the bar (gate 2). */}
      <div {...lockOk}
        className="fixed inset-0 z-[192]"
        data-testid="menu-backdrop"
        aria-hidden
        onPointerDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
      />
      <motion.div {...lockOk}
        ref={ref}
        id={id}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.12 }}
        role="menu"
        aria-label={label}
        data-menu-up={place?.up ? '' : undefined}
        className={cn('fixed z-[192]', place?.scrolls && 'overflow-y-auto overscroll-contain', className)}
        style={
          place
            ? { top: place.top, right: place.right, maxHeight: place.maxHeight }
            : // First frame: measured, not seen.
              { top: 0, right: 0, visibility: 'hidden' }
        }
      >
        {children}
      </motion.div>
    </>,
    document.body,
  );
};

export interface RowMenuAction {
  label: string;
  /** What it means or why it can't, in small under the label. */
  hint?: string;
  icon: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
}

/** The "…" at the end of a row: it opens the Options sheet, as every other "…" does. */
export const RowMenu: React.FC<{
  /** "Actions for Marta C." */
  label: string;
  /** What the actions are for ("Marta C."): over the sheet's title. */
  name: string;
  actions: RowMenuAction[];
  busy?: boolean;
  className?: string;
}> = ({ label, name, actions, busy = false, className }) => {
  const [open, setOpen] = React.useState(false);
  const button = React.useRef<HTMLButtonElement | null>(null);
  if (actions.length === 0) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={busy}
        className={cn('relative z-10 w-11 h-11 shrink-0 flex items-center justify-center rounded-full', className)}
      >
        {busy ? <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden /> : <MoreHorizontal className="w-[18px] h-[18px]" aria-hidden />}
      </button>
      <OptionsSheet
        open={open}
        onClose={() => setOpen(false)}
        overline={name}
        actions={actions.map((a) => ({
          key: a.label,
          label: a.label,
          hint: a.hint,
          icon: a.icon,
          danger: a.danger,
          disabled: a.disabled,
          onSelect: () => {
            // The row goes with its sheet: what opens from it gives the focus back to the "…".
            button.current?.focus({ preventScroll: true });
            a.run();
          },
        }))}
      />
    </>
  );
};

/** A filter menu's choices, one in force: the arrows, Home and End go through them, Tab leaves. */
export function MenuChoices({ onTab, children }: { onTab: () => void; children: React.ReactNode }) {
  const list = React.useRef<HTMLDivElement>(null);
  const items = () => Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
  return (
    <div
      ref={list}
      onKeyDown={(e) => {
        if (e.key === 'Tab') return onTab();
        const all = items();
        const now = all.indexOf(document.activeElement as HTMLElement);
        const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: all.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        all[(to + all.length) % all.length]?.focus();
      }}
    >
      {children}
    </div>
  );
}
