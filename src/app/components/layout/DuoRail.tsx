import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Search,
  X,
  Loader2,
  IconPlus,
  type IconProps,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { OfflineDot, useOfflineNamed } from '@/app/components/bw/OfflineDot';
import { haptic } from '@/lib/haptics';
import { useAuth } from '@/lib/AuthContext';
import { useRailHost, useRailSnapshot } from '@/lib/railActions';
import { useRailLayout } from '@/lib/deviceRegions';
import { usePosture } from '@/lib/posture';
import { KEYBOARD_EVENT, isKeyboardOpen } from '@/lib/keyboardInsets';
import { personInitials } from '@/lib/personName';
import { useT } from '@/lib/i18n';
import { badgeText, unreadName, withVisibleText } from '@/lib/a11yNames';

/* ─────────────────────────────────────────────────────────────────────────
 * iPhone Duo side rail, 1:1 with Figma "11 · Foldables":
 *   Duo/Side Tab Bar   – glass, 48 wide (Apple's Duo bar width), r24,
 *                        padding 12, gap 14: Home · Calendar · Create (40) · Chat
 *   Duo/Side Actions   – glass, 8pt below: Back · the screen's actions
 *                        (close, new, stage…) · Search · profile (40)
 *   Duo/Rail Search Field – glass 52pt pill, 8pt left of the rail,
 *                        centred on the Search button.
 * Both containers sit in the system column under the clock and battery and
 * are centred together in the space left below it. Nothing of the app's
 * chrome stays in the screen's top bar.
 *
 * The rail follows the column: on the right normally, on the left when the
 * column is on the leading edge (Split View, left window). In Laptop pose it
 * moves down onto the Deck (the flat bottom half), below the fold.
 * ───────────────────────────────────────────────────────────────────────── */

export interface RailTab {
  key: string;
  label: string;
  icon: React.ComponentType<IconProps>;
  isActive: boolean;
  onClick: () => void;
  badgeCount?: number;
}

interface DuoRailProps {
  tabs: RailTab[];
  isPlusMenuOpen: boolean;
  onPlus: () => void;
  isProfileOpen: boolean;
  /** Settings (the profile's hub) or a page of it is on screen: the profile is the lit item (3). */
  profileLit?: boolean;
  onProfile: () => void;
  /** A create/edit flow is open: the profile stays visible but inactive. */
  profileLocked?: boolean;
  /** Tab bar visibility (hidden while a full-screen layer is open). */
  showTabs: boolean;
}

/** 24pt icon over a 4pt dot, 32pt tall (Figma tab cell). */
/** First-run tour anchors of the rail's tabs (src/lib/guidedTour.ts). */
const RAIL_TOUR: Record<string, string> = { Home: 'home', Events: 'calendar', Chat: 'chat' };

const Cell: React.FC<{
  label: string;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  dot?: boolean;
  active?: boolean;
  badgeCount?: number;
  buttonRef?: React.Ref<HTMLButtonElement>;
  expanded?: boolean;
  /** Keep focus where it is (the Search button must not blur its own field). */
  keepFocus?: boolean;
  tone?: 'destructive';
  /** First-run tour anchor (src/lib/guidedTour.ts). */
  tour?: string;
  children: React.ReactNode;
}> = ({ label, onClick, dot = false, active = true, badgeCount, buttonRef, expanded, keepFocus, tone, tour, children }) => {
  const t = useT();
  return (
  <button
    ref={buttonRef}
    type="button"
    data-tour={tour}
    onClick={onClick}
    onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
    // The badge's count is in the name (WCAG 2.5.3); the tooltip stays short.
    aria-label={unreadName(t, label, badgeCount)}
    title={label}
    aria-current={dot && active ? 'page' : undefined}
    aria-expanded={expanded}
    className={cn(
      'relative w-11 h-8 shrink-0 flex flex-col items-center gap-1 outline-none cursor-pointer',
      "after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']",
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground rounded-[12px]',
      tone === 'destructive' ? 'text-destructive' : active ? 'text-foreground' : 'text-foreground/55',
    )}
  >
    <span className="relative w-6 h-6 flex items-center justify-center [&_svg]:w-6 [&_svg]:h-6">
      {children}
      {badgeCount !== undefined && badgeCount > 0 && (
        <span data-held-size style={{ '--held-size': '9px' } as React.CSSProperties} className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-destructive-solid text-white text-[9px] font-bold flex items-center justify-center leading-none pointer-events-none">
          {badgeText(badgeCount)}
        </span>
      )}
    </span>
    <span aria-hidden="true" className="w-1 h-1 rounded-full bg-foreground transition-opacity duration-150" style={{ opacity: dot ? 1 : 0 }} />
  </button>
  );
};

const motionFrom = (edge: 'left' | 'right') => {
  const off = edge === 'left' ? -96 : 96;
  return {
    initial: { x: off, opacity: 0 },
    animate: { x: 0, opacity: 1 },
    exit: { x: off, opacity: 0 },
    transition: { duration: 0.25, ease: [0.32, 0.72, 0, 1] as const },
  };
};

/** Spacing of a rail packed into a short column (see DuoRail, `fit`). */
export const RAIL_COMPACT = { padTop: 8, gap: 6, pillPy: 6, groupGap: 6 } as const;
const RAIL_NORMAL = { padTop: 40, gap: 14, pillPy: 12, groupGap: 8 } as const;

/**
 * How the side rail fits its column: 'normal' (Figma spacing), 'compact'
 * (RAIL_COMPACT) or 'scroll' (too long even then). Computed from the rail's
 * pills and the column clearances deviceRegions sets (camera block top or
 * bottom, the tight landscape spacing), so it doesn't depend on the spacing
 * the rail currently has.
 */
export function railFit(el: HTMLElement): 'normal' | 'compact' | 'scroll' {
  const root = getComputedStyle(document.documentElement);
  const px = (name: string, fallback: number) => {
    const v = root.getPropertyValue(name).trim();
    const n = v ? parseFloat(v) : NaN;
    return Number.isFinite(n) ? n : fallback;
  };
  const padTop = px('--bw-rail-pad-top', RAIL_NORMAL.padTop);
  const gap = px('--bw-rail-gap', RAIL_NORMAL.gap);
  const cameraTop = px('--bw-rail-camera-top', 0);
  const clearBottom = px('--bw-rail-clear-bottom', 0);
  const pills = Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.getAttribute('aria-hidden') !== 'true');
  let items = 0;
  let gaps = 0;
  for (const p of pills) {
    const kids = Array.from(p.children) as HTMLElement[];
    items += kids.reduce((sum, k) => sum + k.offsetHeight, 0);
    gaps += Math.max(0, kids.length - 1);
  }
  const groupGaps = Math.max(0, el.children.length - 1);
  const need = (s: { padTop: number; gap: number; pillPy: number; groupGap: number }) =>
    Math.max(s.padTop, cameraTop) + items + pills.length * 2 * s.pillPy + gaps * s.gap + groupGaps * s.groupGap + clearBottom;
  const avail = el.clientHeight;
  if (!avail || !pills.length) return 'normal';
  if (need({ ...RAIL_NORMAL, padTop, gap }) <= avail) return 'normal';
  if (need(RAIL_COMPACT) <= avail) return 'compact';
  return 'scroll';
}

/** Laptop pose: the bar groups rise from the Deck's bottom edge. */
const deckMotion = {
  initial: { y: 24, opacity: 0 },
  animate: { y: 0, opacity: 1 },
  exit: { y: 24, opacity: 0 },
  transition: { duration: 0.25, ease: [0.32, 0.72, 0, 1] as const },
};

export const DuoRail: React.FC<DuoRailProps> = ({ tabs, isPlusMenuOpen, onPlus, isProfileOpen, profileLit = false, onProfile, profileLocked = false, showTabs }) => {
  useRailHost();
  const t = useT();
  const { actions, back, search, fullScreen, tone } = useRailSnapshot();
  const { railEdge } = useRailLayout();
  const onLeft = railEdge === 'left';
  // Laptop pose: navigation lives on the Deck, never across the fold.
  const onDeck = usePosture().posture === 'tabletop';
  const containerMotion = onDeck ? deckMotion : motionFrom(railEdge);
  // Tabs show on the main screens, sheets and the profile, not over full-screen layers.
  const tabsVisible = showTabs && !fullScreen;
  const { profile } = useAuth();
  const [fieldOpen, setFieldOpen] = useState(false);
  const [fieldTop, setFieldTop] = useState(0);
  const searchBtnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // A short column (closed, turned, with the camera block at the top: 466 pt
  // less 90 for the camera) can be shorter than the rail group: the Chat tab
  // and a gig carry up to eight buttons. Then the rail packs tighter
  // ('compact': smaller margins, gaps and pill padding), and if even that
  // doesn't fit, the column itself scrolls ('scroll'), so every button stays
  // reachable. Measured from the buttons, so any set of screen actions fits.
  const railRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<'normal' | 'compact' | 'scroll'>('normal');
  useLayoutEffect(() => {
    const el = railRef.current;
    if (!el || onDeck) {
      setFit('normal');
      return;
    }
    const measure = () => setFit(railFit(el));
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    window.addEventListener('bwlayout', measure);
    return () => {
      ro?.disconnect();
      mo.disconnect();
      window.removeEventListener('bwlayout', measure);
    };
  }, [onDeck]);
  const fitStyle: React.CSSProperties | undefined =
    onDeck || fit === 'normal'
      ? undefined
      : ({
          '--bw-rail-pad-top': `${RAIL_COMPACT.padTop}px`,
          '--bw-rail-gap': `${RAIL_COMPACT.gap}px`,
          '--bw-rail-pill-py': `${RAIL_COMPACT.pillPy}px`,
          '--bw-rail-group-gap': `${RAIL_COMPACT.groupGap}px`,
        } as React.CSSProperties);

  const initials = (() => {
    const name = profile?.full_name?.trim();
    if (name) {
      const parts = name.split(/\s+/);
      return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 2)).toUpperCase();
    }
    return personInitials(profile, 'ME');
  })();
  const profileNamed = useOfflineNamed(withVisibleText(profile?.avatar_url ? null : initials, isProfileOpen ? t('Close profile') : t('Open profile')));

  // A newly active search opens its field when it asks to (e.g. "Search events");
  // otherwise a change of screen closes it.
  const searchId = search?.id ?? null;
  useEffect(() => {
    setFieldOpen(!!search?.autoFocus && !search?.onActivate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchId]);
  // A new layer on top (Back changes) also closes the field.
  const backId = back?.id ?? null;
  useEffect(() => {
    setFieldOpen((open) => (open && search?.autoFocus ? open : false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backId]);

  // Centre the field on the Search button. While the keyboard is up the web
  // view ends at the keyboard and the rail group may scroll the button out of
  // view, so the field sits just above the keyboard instead, where the person
  // is typing.
  useLayoutEffect(() => {
    if (!fieldOpen) return;
    const place = () => {
      const bottom = window.innerHeight - 52 - 12;
      if (isKeyboardOpen()) {
        setFieldTop(Math.max(12, bottom));
        return;
      }
      const r = searchBtnRef.current?.getBoundingClientRect();
      if (r) setFieldTop(Math.max(12, Math.min(bottom, Math.round(r.top + 12 - 26))));
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('bwlayout', place);
    window.addEventListener(KEYBOARD_EVENT, place);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('bwlayout', place);
      window.removeEventListener(KEYBOARD_EVENT, place);
    };
  }, [fieldOpen, tabsVisible, !!back, onDeck, railEdge]);

  // The keyboard going away (tap outside, swipe, Android Back) ends the search
  // entry: iOS keeps the input focused after Keyboard.hide(), so without this
  // the field stayed floating over the content. The query stays applied and
  // the Search button keeps its dot; a tap reopens the field.
  useEffect(() => {
    if (!fieldOpen) return;
    const onKeyboard = (e: Event) => {
      if ((e as CustomEvent<{ open: boolean }>).detail?.open) return;
      setFieldOpen(false);
      inputRef.current?.blur();
    };
    window.addEventListener(KEYBOARD_EVENT, onKeyboard);
    return () => window.removeEventListener(KEYBOARD_EVENT, onKeyboard);
  }, [fieldOpen]);

  useEffect(() => {
    if (fieldOpen) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, [fieldOpen]);

  const fieldVisible = fieldOpen && !!search && !search.onActivate;

  const onSearchTap = () => {
    if (!search) return;
    haptic.tap();
    if (fieldVisible) {
      setFieldOpen(false);
      inputRef.current?.blur();
      return;
    }
    // Focus now, inside the tap, so iOS shows the keyboard. "Search events"
    // swaps in its field entry on the next render and keeps this focus.
    inputRef.current?.focus({ preventScroll: true });
    if (search.onActivate) search.onActivate();
    else setFieldOpen(true);
  };

  return (
    <>
      <div
        ref={railRef}
        data-tour-bar=""
        data-fit={onDeck ? undefined : fit}
        // Dark layers (Stage mode) get the dark-theme tokens: dark glass, light icons.
        // Scrolls (scrollbar hidden) when the keyboard shrinks the viewport
        // below the rail group, so the bottom actions stay reachable; safe
        // centring keeps the top reachable too once it overflows.
        className={cn(
          // bw-duo-rail: Stage mode full screen hides it (src/styles/stage.css).
          'bw-duo-rail fixed z-[190] flex items-center',
          onDeck ? 'gap-2' : 'gap-[var(--bw-rail-group-gap,8px)]',
          // Only a rail too long for its column takes touches itself, so it
          // can be scrolled; otherwise taps between the pills pass through.
          fit === 'scroll' && !onDeck ? 'pointer-events-auto' : 'pointer-events-none',
          onDeck
            ? 'flex-row justify-center-safe overflow-x-auto overflow-y-hidden'
            : 'flex-col justify-center-safe overflow-y-auto overflow-x-hidden',
          'overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          tone === 'dark' && 'dark',
        )}
        // Figma "Duo" frames centre the rail group 20pt below the display's
        // middle (y 359 of 678 closed, 355 of 669 open), clear of the clock.
        // On the Deck the group centres in the bottom half instead.
        // Laptop pose (Figma "Duo · 11 Laptop pose"): the bar lies along the
        // Deck's bottom edge, closest to the hands, never across the fold.
        style={
          onDeck
            ? {
                left: 0,
                right: 0,
                bottom: 0,
                paddingInline: 12,
                paddingBottom: 'max(12px, calc(var(--safe-bottom, 0px) - 4px))',
              }
            : {
                top: 0,
                bottom: 0,
                paddingTop: 'var(--bw-rail-pad-top, 40px)',
                width: 'var(--bw-rail-w)',
                ...(onLeft ? { left: 0 } : { right: 0 }),
                ...fitStyle,
              }
        }
        // Any other rail button closes the search field.
        onPointerDownCapture={(e) => {
          if (fieldOpen && !searchBtnRef.current?.contains(e.target as Node)) setFieldOpen(false);
        }}
      >
        {/* Equal spacers keep the group centred as in Figma; their minimum heights
            (deviceRegions) step it away from the clock / camera block, top or
            bottom, only when the two would meet. */}
        {!onDeck && <span aria-hidden style={{ flex: '1 1 0', minHeight: 'max(0px, calc(var(--bw-rail-camera-top, 0px) - var(--bw-rail-pad-top, 40px)))' }} />}
        <AnimatePresence initial={false}>
          {tabsVisible && (
            <motion.nav
              key="tabs"
              aria-label={t('Main')}
              {...containerMotion}
              className={cn('bw-glass pointer-events-auto shrink-0 rounded-[24px] flex items-center', onDeck ? 'gap-[14px] h-12 px-3 flex-row' : 'gap-[var(--bw-rail-gap,14px)] w-12 py-[var(--bw-rail-pill-py,12px)] flex-col')}
            >
              {tabs.slice(0, 2).map((tab) => (
                <Cell key={tab.key} tour={RAIL_TOUR[tab.key]} label={tab.label} onClick={tab.onClick} dot={tab.isActive} active={tab.isActive} badgeCount={tab.badgeCount}>
                  <tab.icon color="currentColor" size={24} strokeWidth={tab.isActive ? 2.2 : 2} />
                </Cell>
              ))}
              <motion.button
                type="button"
                data-tour="create"
                aria-label={isPlusMenuOpen ? t('Close create menu') : t('Create')}
                aria-expanded={isPlusMenuOpen}
                onClick={onPlus}
                whileTap={{ scale: 0.94 }}
                // Part U (U1.4): the "+" is white (lime is the screen's one primary
                // action); it stays a + while the sheet (with its own close) is open.
                // Drawn 40 as in Figma, taken by a finger at 44.
                className="relative after:absolute after:-inset-0.5 after:rounded-full after:content-[''] w-10 h-10 shrink-0 rounded-full flex items-center justify-center cursor-pointer bg-white text-black ring-1 ring-black/10"
              >
                <IconPlus size={24} color="currentColor" strokeWidth={2.4} />
              </motion.button>
              {tabs.slice(2).map((tab) => (
                <Cell key={tab.key} tour={RAIL_TOUR[tab.key]} label={tab.label} onClick={tab.onClick} dot={tab.isActive} active={tab.isActive} badgeCount={tab.badgeCount}>
                  <tab.icon color="currentColor" size={24} strokeWidth={tab.isActive ? 2.2 : 2} />
                </Cell>
              ))}
            </motion.nav>
          )}
        </AnimatePresence>
        {/* Duo/Side Actions is always on screen: the profile stays reachable.
            Outside the tabs' AnimatePresence, which draws its children from its
            own state: when the tabs finished leaving it could put back the
            toolbar of an earlier render (the page's Go back, Create and Search
            in place of the Back of the form just opened on top), and that stayed
            until the next change of the rail. Seen on slow devices (CI 11-23). */}
          <motion.div
            role="toolbar"
            aria-label={t('Screen actions, search and profile')}
            // A layer's Close and Back move here on the Duo: a trapped layer's
            // Tab cycle includes this toolbar (src/lib/focusTrap.ts).
            data-bw-trap-include=""
            {...containerMotion}
            // (Already there when the rail shows up: no entrance of its own.)
            initial={false}
            className={cn('bw-glass pointer-events-auto shrink-0 rounded-[24px] flex items-center', onDeck ? 'gap-[14px] h-12 px-3 flex-row' : 'gap-[var(--bw-rail-gap,14px)] w-12 py-[var(--bw-rail-pill-py,12px)] flex-col')}
          >
            {back && (
              <Cell label={back.label} onClick={() => { haptic.tap(); back.run(); }}>
                <ArrowLeft />
              </Cell>
            )}
            {/* Closes and the like first, the screen's primary action last
                (Apple's Duo toolbar order; Figma "Duo/Side Actions" slots). */}
            {[...actions.filter((x) => !x.prominent), ...actions.filter((x) => x.prominent)].map((a) =>
              a.prominent ? (
                <motion.button
                  key={a.id}
                  type="button"
                  aria-label={a.label}
                  title={a.label}
                  disabled={a.disabled}
                  onClick={(e) => { haptic.tap(); a.run(e.currentTarget); }}
                  whileTap={{ scale: 0.94 }}
                  className="relative after:absolute after:-inset-0.5 after:rounded-full after:content-[''] w-10 h-10 shrink-0 rounded-full flex items-center justify-center cursor-pointer bg-surface-inverse text-surface-inverse-foreground disabled:opacity-40 [&_svg]:w-5 [&_svg]:h-5"
                >
                  {a.icon}
                </motion.button>
              ) : (
                <Cell
                  key={a.id}
                  label={a.label}
                  onClick={(e) => { if (a.disabled) return; haptic.tap(); a.run(e.currentTarget); }}
                  badgeCount={a.badgeCount}
                  active={!a.disabled}
                  tone={a.destructive ? 'destructive' : undefined}
                >
                  {a.icon}
                </Cell>
              ),
            )}
            {search && (
              <Cell
                label={search.label}
                onClick={onSearchTap}
                dot={!!search.value}
                buttonRef={searchBtnRef}
                keepFocus={fieldOpen}
                expanded={search.onActivate ? undefined : fieldOpen}
              >
                <Search />
              </Cell>
            )}
            <button
              type="button"
              data-tour="settings"
              onClick={() => { haptic.tap(); onProfile(); }}
              disabled={profileLocked}
              // Initials on its face (no photo) are part of its name.
              aria-label={profileNamed.name}
              aria-expanded={isProfileOpen}
              // The profile is the Duo's Settings item: lit while Settings is open (3).
              aria-current={isProfileOpen || profileLit ? 'page' : undefined}
              data-held-size
              style={{ '--held-size': '18px' } as React.CSSProperties}
              className={cn(
                "relative after:absolute after:-inset-[3.5px] after:rounded-full after:content-['']",
                'w-10 h-10 shrink-0 rounded-full bg-white border-[1.5px] border-border text-black bw-h3 flex items-center justify-center cursor-pointer',
                'disabled:opacity-40 disabled:cursor-default transition-opacity',
                'outline-2 outline-offset-0 transition-[outline-color]',
                isProfileOpen ? 'outline outline-accent' : 'outline-none',
              )}
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="w-full h-full rounded-full object-cover pointer-events-none select-none" />
              ) : (
                initials
              )}
              {profileNamed.off && <OfflineDot />}
            </button>
          </motion.div>
        {!onDeck && <span aria-hidden style={{ flex: '1 1 0', minHeight: 'var(--bw-rail-clear-bottom, 0px)' }} />}
      </div>

      {/* Duo/Rail Search Field. Always mounted so the Search tap can focus it
          inside the same gesture (iOS only opens the keyboard that way). */}
      <motion.label
        aria-hidden={!fieldVisible}
        initial={false}
        animate={fieldVisible ? { opacity: 1, x: 0, y: 0, scaleX: 1 } : onDeck ? { opacity: 0, x: 0, y: 16, scaleX: 1 } : { opacity: 0, x: onLeft ? -24 : 24, y: 0, scaleX: 0.92 }}
        transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
        className={cn(
          tone === 'dark' && 'dark',
          'bw-glass fixed z-[191] h-[52px] rounded-full px-4 flex items-center gap-3 text-foreground',
          onLeft ? 'origin-left' : 'origin-right',
          !fieldVisible && 'pointer-events-none',
        )}
        style={onDeck ? {
          // Above the Deck's bottom bar, across the Deck.
          bottom: 'calc(max(12px, calc(var(--safe-bottom, 0px) - 4px)) + 56px)',
          left: 12,
          right: 12,
        } : {
          top: fieldTop,
          ...(onLeft
            ? { left: 'calc(var(--bw-rail-w) / 2 + 24px + 8px)' }
            : { right: 'calc(var(--bw-rail-w) / 2 + 24px + 8px)' }),
          width: 'min(399px, calc(100vw - var(--bw-rail-w) - 36px))',
        }}
      >
        <span className="sr-only">{search?.label}</span>
        {search?.busy ? (
          <Loader2 className="w-5 h-5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
        ) : (
          <Search className="w-5 h-5 shrink-0" aria-hidden />
        )}
        <input
          ref={inputRef}
          type="search"
          tabIndex={fieldVisible ? 0 : -1}
          value={search?.value ?? ''}
          placeholder={search?.placeholder}
          onChange={(e) => search?.onChange(e.target.value)}
          onKeyDown={(e) => {
            search?.onKeyDown?.(e);
            if (e.key === 'Escape' || e.key === 'Enter') {
              // Escape closes the search field, not the screen beneath.
              if (e.key === 'Escape') e.preventDefault();
              setFieldOpen(false);
              inputRef.current?.blur();
            }
          }}
          onBlur={() => setFieldOpen(false)}
          enterKeyHint="search"
          className="flex-1 min-w-0 bg-transparent outline-none bw-body-lg placeholder:text-muted-foreground/60 [&::-webkit-search-cancel-button]:hidden"
        />
        {fieldVisible && search?.value && (
          <button
            type="button"
            // Keep focus in the field so clearing doesn't close it.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              search.onChange('');
              inputRef.current?.focus({ preventScroll: true });
            }}
            aria-label={t('Clear search')}
            className="-m-2 p-2 shrink-0 text-muted-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </motion.label>
    </>
  );
};

export default DuoRail;
