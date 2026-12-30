import React, { useRef, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Mic,
  Music,
  File,
  User,
  Plane,
  ArrowUpRight,
  IconHome,
  IconCalendar,
  IconChat,
  IconPlus,
  IconClose,
  IconMenu,
  FileMusic,
  type IconProps,
} from '@/app/components/icons';
import { BwSheet } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';
import { TabName, CreateEventType } from '@/app/types';
import { haptic } from '@/lib/haptics';
import { springs } from '@/styles/motion';
import { useRailLayout } from '@/lib/deviceRegions';
import { DuoRail } from './DuoRail';
import { useT } from '@/lib/i18n';
import { badgeText, unreadName } from '@/lib/a11yNames';
import { FitText } from '@/app/components/bw/FitText';
import { longestWord } from '@/lib/textScale';
import { bandTabWord } from '@/lib/bandTab';
import { useMySongsOn } from '@/lib/mySongs/flag';

/**
 * The names under the icons: 12 px, the app's smallest (2.0). Written as a word, not in wide capitals: so "Kalender" and
 * "Einstellungen" are whole at 12 px on a phone 320 wide. 11 px only where the phone's own font is wider.
 */
const NAV_LABEL_SIZES = [12, 11] as const;
const NAV_LABEL = 'block max-w-full font-sans font-medium leading-none tracking-[-0.02em] whitespace-nowrap';
/** The unread count: a number to read, on a tablet's bar as on the phone. */
const NAV_BADGE = 'min-w-[18px] h-[18px] px-1 rounded-full bg-destructive-solid text-white text-[12px] font-bold flex items-center justify-center leading-none pointer-events-none';

interface BottomNavigationProps {
  activeTab: TabName;
  /**
   * The item to light, from the navigation model (src/app/nav): the section
   * of the page on screen, so Settings stays lit on all its pages (3). Without
   * it, the tab (or Settings while its hub is open).
   */
  lit?: 'Home' | 'Events' | 'Chat' | 'Settings';
  setActiveTab: (tab: TabName) => void;
  isPlusMenuOpen: boolean;
  setIsPlusMenuOpen: (open: boolean) => void;
  isControlDeckOpen?: boolean;
  isIdentityOpen: boolean;
  toggleControlDeck?: () => void;
  toggleIdentity?: () => void;
  /** Settings tapped while already active: back to the Account hub from a page opened on it. */
  onSettingsReselect?: () => void;
  /** iPhone Duo rail profile button (opens over any screen). */
  onRailProfile?: () => void;
  railProfileLocked?: boolean;
  closeMenus: () => void;
  onCreateEvent: (type: CreateEventType) => void;
  isHidden: boolean;
  isAdmin: boolean;
  /** The account may not use band features (`!useBandFeatures()`, src/lib/bandFeatures.ts): nothing that needs a band is offered. */
  isSolo?: boolean;
  /** The account has at least one chat: with no band, Chat stays only then (owner, 11-29). */
  hasChats?: boolean;
  /** No band, Chat pressed: the app answers "Band required" (the tab does not change). */
  onBandRequired?: (reason: 'chat') => void;
  isScrollingDown?: boolean;
  unreadChatCount?: number;
}

type TabDescriptor = {
  key: string;
  label: string;
  icon: React.ComponentType<IconProps>;
  isActive: boolean;
  onClick: () => void;
  badgeCount?: number;
};

/* ═══ Shared spring config — unified design system springs ═══ */

const SPRING = springs.smooth;

/* ═══ Tab index map ═══ */


/* ═══ Discrete pill positions (hardcoded from layout) ═══
 *
 * Layout: px-2 (8px) | tab | gap-x-2 (8px) | tab | gap-x-2 | mx-1 (4px) | plus (44px) | mx-1 (4px) | gap-x-2 | tab | gap-x-2 | tab | px-2
 * Tab width = w-16 = 64px
 * Pill width = 72px
 *
 * Positions (left offset of pill, half-width = 36):
 *   Home:    40 - 36 =  4
 *   Events: 112 - 36 = 76
 *   Chat:   244 - 36 = 208
 *   Settings:316 - 36 = 280
 *
 * Note: No separate shrunk positions needed — the container scale (0.78)
 * handles the visual shrink uniformly, avoiding conflicting layout animations.
 */



/** First-run tour anchors (src/lib/guidedTour.ts). */
const TOUR_ANCHOR: Record<string, string> = { Home: 'home', Events: 'calendar', Chat: 'chat', Settings: 'settings' };

/** The size the phone's larger text starts from, where it stops growing (src/styles/large-text.css). */
const heldSize = (size: string, label?: string) => ({ '--held-size': size, ...(label ? { '--longest': longestWord(label) } : {}) }) as React.CSSProperties;

/* ═══ NavTab sub-component — Framer Motion layout for auto-size animation ═══ */

const NavTab: React.FC<{
  tabKey: string;
  label: string;
  icon: React.ComponentType<IconProps>;
  isActive: boolean;
  onClick: () => void;
  isScrollingDown: boolean;
  badgeCount?: number;
  labelled?: boolean;
  /** Tablet landscape: a tile in the docked rail (icon over its name). */
  railTile?: boolean;
}> = ({ tabKey, label, icon: Icon, isActive, onClick, isScrollingDown, badgeCount, labelled = false, railTile = false }) => {
  const t = useT();
  // Figma "Bottom Nav": the active tab is full opacity, the others dimmed.
  void isScrollingDown;
  const badge =
    badgeCount !== undefined && badgeCount > 0 ? (
      <span data-held-size style={heldSize('12px')} className={cn('absolute', railTile ? '-top-2 -right-3' : labelled ? '-top-2.5 -right-2' : '-top-1 -right-3', NAV_BADGE, 'ring-2 ring-background')}>
        {badgeText(badgeCount)}
      </span>
    ) : null;
  if (railTile) {
    // iPad landscape rail (design a/17): a tile as wide as the rail, icon over its name;
    // the active one is the inverse (white on dark, black on light).
    return (
      <button
        data-nav-tile
        data-tab-key={tabKey}
        data-tour={TOUR_ANCHOR[tabKey]}
        onClick={onClick}
        aria-current={isActive ? 'page' : undefined}
        aria-label={unreadName(t, label, badgeCount)}
        className={cn(
          'relative z-10 outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0 w-full h-[62px] rounded-[18px] flex flex-col items-center justify-center gap-[5px] cursor-pointer transition-colors duration-150',
          isActive ? 'bg-foreground text-background' : 'text-foreground hover:bg-foreground/[0.06]',
        )}
      >
        <FitText
          aria-hidden="true"
          data-nav-label=""
          text={label}
          sizes={NAV_LABEL_SIZES}
          style={heldSize('12px', label)}
          maxLines={1}
          className={NAV_LABEL}
        />{' '}
        <span className="relative order-first w-6 h-6 flex items-center justify-center">
          <Icon color="currentColor" size={22} strokeWidth={isActive ? 2.2 : 2} />
          {badge}
        </span>
      </button>
    );
  }
  if (labelled) {
    // iPad portrait tab bar (design a/04): icon + label pills; the active one is solid.
    return (
      <button
        data-held-size
        style={heldSize('14px')}
        data-tab-key={tabKey}
        data-tour={TOUR_ANCHOR[tabKey]}
        onClick={onClick}
        aria-current={isActive ? 'page' : undefined}
        aria-label={badgeCount ? unreadName(t, label, badgeCount) : undefined}
        className={cn(
          'relative z-10 outline-none focus-visible:ring-2 focus-visible:ring-ring shrink-0 h-[52px] px-[18px] rounded-full flex items-center gap-3 cursor-pointer transition-colors duration-150',
          'font-sans font-medium text-[14px] leading-none whitespace-nowrap',
          isActive ? 'bg-foreground text-background' : 'text-foreground hover:bg-foreground/[0.06]',
        )}
      >
        {/* The label comes first in the DOM (the icon is drawn first): the
            visible text reads "Chat 2" as the name does (WCAG 2.5.3). */}
        {label}
        <span className="relative order-first w-5 h-5 flex items-center justify-center">
          <Icon color="currentColor" size={20} strokeWidth={isActive ? 2.2 : 2} />
          {badge}
        </span>
      </button>
    );
  }
  // Phone (Part U, U1.7): icon with its name underneath, so every tab says
  // what it is. The active tab is full strength; the others are dimmed.
  return (
    <button
      data-nav-tab
      data-tab-key={tabKey}
      data-tour={TOUR_ANCHOR[tabKey]}
      onClick={onClick}
      // The unread count is in the name: the badge alone isn't read out.
      aria-label={unreadName(t, label, badgeCount)}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        // Two tabs share their half of the bar by the length of their names ("Einstellungen" gets the room).
        'relative z-10 outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[14px] flex-auto min-w-11 max-w-[88px] h-12 flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer',
        isActive ? 'text-foreground' : 'text-foreground/70 hover:text-foreground/85'
      )}
    >
      {/* The name comes first in the DOM (the icon is drawn above it): the
          visible text reads "Chat 2" as the accessible name does (WCAG 2.5.3). */}
      <FitText
        aria-hidden="true"
        data-nav-label=""
        text={label}
        sizes={NAV_LABEL_SIZES}
        style={heldSize('12px', label)}
        maxLines={1}
        className={cn(NAV_LABEL, isActive && 'font-semibold')}
      />
      {/* A space between the name and the badge: "Chat 2", not "Chat2". */}{' '}
      <span className="relative order-first w-6 h-6 flex items-center justify-center">
        <Icon color="currentColor" size={22} strokeWidth={isActive ? 2.2 : 2} />
        {badge}
      </span>
    </button>
  );
};

/* ═══ BottomNavigation ═══ */

/** One side of the bar: as is, or (grouped, the phone) a half of it with its tabs spread out, so the + stays in the middle. */
const TabGroup: React.FC<{ grouped: boolean; children: React.ReactNode }> = ({ grouped, children }) => (
  <div data-nav-half className={grouped ? 'flex-1 min-w-0 flex items-center justify-evenly' : 'contents'}>{children}</div>
);

export const BottomNavigation: React.FC<BottomNavigationProps> = ({
  activeTab,
  lit,
  setActiveTab,
  isPlusMenuOpen,
  setIsPlusMenuOpen,
  isControlDeckOpen,
  isIdentityOpen,
  toggleControlDeck,
  toggleIdentity,
  onSettingsReselect,
  onRailProfile,
  railProfileLocked = false,
  closeMenus,
  onCreateEvent,
  isHidden,
  isAdmin,
  isSolo = false,
  hasChats = false,
  onBandRequired,
  isScrollingDown = false,
  unreadChatCount = 0,
}) => {
  const t = useT();
  const mySongs = useMySongsOn();
  const navRef = useRef<HTMLDivElement>(null);
  
  const [forceOpen, setForceOpen] = useState(false);
  const [localScrollDown, setLocalScrollDown] = useState(false);
  const scrollTrackersRef = useRef<WeakMap<Element, { pivotTop: number; isDown: boolean }>>(new WeakMap());

  // When parent reports scrolling up, allow force-open to be cleared
  useEffect(() => {
    if (!isScrollingDown) {
      setForceOpen(false);
    }
  }, [isScrollingDown]);

  // When local (overlay) scroll detects downward motion, allow shrinking
  useEffect(() => {
    if (localScrollDown) {
      setForceOpen(false);
    }
  }, [localScrollDown]);

  // Local scroll detection — captures scroll on overlay scrollable containers
  // (e.g., IdentityHub) using 18px pivot hysteresis to prevent micro-tremor bounce.
  useEffect(() => {
    const THRESHOLD = 18;
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement | Document;
      const scrollEl = target instanceof Document ? document.documentElement : target;
      if (!(scrollEl instanceof HTMLElement)) return;

      const maxScroll = scrollEl.scrollHeight - scrollEl.clientHeight;
      // Ignore horizontal pill bars or non-vertically-scrollable elements
      if (maxScroll <= 24) return;

      const currentTop = Math.max(0, Math.min(scrollEl.scrollTop ?? 0, maxScroll));
      let tracker = scrollTrackersRef.current.get(scrollEl);
      if (!tracker) {
        tracker = { pivotTop: currentTop, isDown: false };
        scrollTrackersRef.current.set(scrollEl, tracker);
      }

      if (currentTop <= 12) {
        if (tracker.isDown) {
          tracker.isDown = false;
          setLocalScrollDown(false);
        }
        tracker.pivotTop = currentTop;
        return;
      }

      if (!tracker.isDown) {
        if (currentTop < tracker.pivotTop) {
          tracker.pivotTop = currentTop;
        } else if (currentTop > 32 && currentTop - tracker.pivotTop >= THRESHOLD) {
          tracker.isDown = true;
          tracker.pivotTop = currentTop;
          setLocalScrollDown(true);
        }
      } else {
        if (currentTop > tracker.pivotTop) {
          tracker.pivotTop = currentTop;
        } else if (tracker.pivotTop - currentTop >= THRESHOLD) {
          tracker.isDown = false;
          tracker.pivotTop = currentTop;
          setLocalScrollDown(false);
        }
      }
    };

    // Use capture phase to catch scroll events on any descendant overlay
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', handleScroll, { capture: true });
  }, []);

  const effectiveIsScrollingDown = (isScrollingDown || localScrollDown) && !forceOpen;
  // iPhone Duo: the side rail (Figma "Duo/Side Tab Bar" + "Duo/Side Actions")
  // replaces the bottom bar entirely.
  const { rail, twoPane, wide, navDock } = useRailLayout();
  // Tablet (iPad frames, Part U · U1.5): the nav is docked to the window's
  // edge, a rail down the left in landscape (a/17), a tab bar across the
  // bottom in portrait (a/04). The content is laid out beside it.
  const labelled = wide && !rail;
  const dock: 'left' | 'bottom' | null = labelled ? (navDock ?? 'bottom') : null;
  const isShrunk = effectiveIsScrollingDown;

  // Tablet: tell the detail panes to keep their content above the bar.
  useEffect(() => {
    const on = labelled && !isHidden;
    document.documentElement.toggleAttribute('data-bw-tab-nav', on);
    return () => document.documentElement.removeAttribute('data-bw-tab-nav');
  }, [labelled, isHidden]);

  const handleTabClick = (tab: TabName) => {
    haptic.tap();
    // No band: there is no Chat tab (below). Should one be reached anyway,
    // say so and offer a band, instead of opening another tab under its name.
    if (isSolo && !hasChats && tab === 'Chat') {
      onBandRequired?.('chat');
      return;
    }
    setActiveTab(tab);
    setForceOpen(true);
    // With the model, the tab change itself closes Settings, once any
    // unsaved changes have been answered: closing it here would turn the
    // light off before that answer (20).
    if (!lit) closeMenus();
  };

  const isSettingsActive = lit ? lit === 'Settings' : isIdentityOpen || !!isControlDeckOpen;
  const isHomeActive = lit ? lit === 'Home' : activeTab === 'Home' && !isSettingsActive;
  const isEventsActive = lit ? lit === 'Events' : activeTab === 'Events' && !isSettingsActive;
  const isChatActive = lit ? lit === 'Chat' : activeTab === 'Chat' && !isSettingsActive;


  const tabs: TabDescriptor[] = [
    { key: 'Home', label: t('Home'), icon: IconHome, isActive: isHomeActive, onClick: () => handleTabClick('Home') },
    { key: 'Events', label: t('Calendar'), icon: IconCalendar, isActive: isEventsActive, onClick: () => handleTabClick('Events') },
    // No band and no chat: no Chat tab at all (plan live-v2 A5), rather
    // than a tab that only answers "you need a band". A no-band account
    // that still has a chat keeps the tab to read it (owner, 11-29).
    ...(isSolo && !hasChats
      ? []
      : [{ key: 'Chat' as const, label: t('Chat'), icon: IconChat, isActive: isChatActive, badgeCount: unreadChatCount, onClick: () => handleTabClick('Chat') }]),
    {
      key: 'Settings',
      label: bandTabWord(t, isSolo),
      icon: IconMenu,
      isActive: isSettingsActive,
      onClick: () => {
        haptic.tap();
        if (!isSettingsActive) {
          if (toggleIdentity) {
            toggleIdentity();
          } else if (toggleControlDeck) {
            toggleControlDeck();
          }
        } else {
          onSettingsReselect?.();
        }
        setForceOpen(true);
      },
    },
  ];
  const leftTabs = tabs.slice(0, 2);
  const rightTabs = tabs.slice(2);
  // Phone bar (full width): uneven sides would push the + off the middle.
  // The tablet pill is as wide as its tabs and stays centred on screen.
  /** Letters on the fuller side; a short name still takes a finger's width. */
  const lettersOf = (side: TabDescriptor[]) => side.reduce((n, tab) => n + Math.max(6, tab.label.length), 0);
  const sideLetters = Math.max(lettersOf(leftTabs), lettersOf(rightTabs));

  /** The create button: white (lime is kept for the screen's one primary action). */
  const plusButton = (place: string) => (
    <motion.button
      type="button"
      data-tour="create"
      aria-label={isPlusMenuOpen ? t('Close create menu') : t('Create')}
      aria-expanded={isPlusMenuOpen}
      onClick={() => {
        haptic.tap();
        setIsPlusMenuOpen(!isPlusMenuOpen);
        setForceOpen(true);
      }}
      className={cn(
        'rounded-full flex items-center justify-center cursor-pointer transition-colors duration-200',
        place,
        // Part U (U1.4): the "+" is white; lime is kept for the screen's one primary action.
        isPlusMenuOpen ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-white text-black ring-1 ring-black/10',
      )}
      style={{ boxShadow: dock ? undefined : '0 12px 32px rgba(0,0,0,0.14)' }}
      whileTap={{ scale: 0.94 }}
    >
      {isPlusMenuOpen ? (
        <IconClose size={dock ? 24 : 28} color="currentColor" strokeWidth={2.4} />
      ) : (
        <IconPlus size={dock ? 24 : 28} color="currentColor" strokeWidth={2.4} />
      )}
    </motion.button>
  );

  /* Figma "Home / Create menu – Admin / Member" rows. */
  const createOptions: {
    key: string;
    type: CreateEventType;
    title: string;
    description: string;
    icon: React.ReactNode;
    tile: string;
  }[] = [
    ...(!isAdmin || isSolo
      ? [{
          key: 'personal',
          type: 'personal' as CreateEventType,
          title: t('New personal gig'),
          description: isSolo ? t('Your own gig and its pay') : t('Yours, outside the band'),
          icon: <User />,
          tile: 'bg-accent-personal text-accent-personal-foreground',
        }]
      : []),
    ...(isAdmin && !isSolo
      ? [{
          key: 'gig',
          type: 'gig' as CreateEventType,
          title: t('New gig'),
          description: t('Lineup, fees, venue and setlist'),
          icon: <Music />,
          tile: 'bg-accent-gig text-accent-gig-foreground',
        }]
      : []),
    // A rehearsal is the band's (an admin schedules it, a member proposes it
    // to the admin): with no band there is nobody to rehearse with or ask.
    ...(!isSolo
      ? [{
          key: 'rehearsal',
          type: 'rehearsal' as CreateEventType,
          title: isAdmin ? t('New rehearsal') : t('Propose rehearsal'),
          description: isAdmin ? t('Set a date, or ask the band') : t('Ask the admins for a date'),
          icon: <Mic />,
          tile: 'bg-accent-rehearsal text-accent-rehearsal-foreground',
        }]
      : []),
    ...(isAdmin && !isSolo
      ? [
          {
            key: 'quote',
            type: 'quote' as CreateEventType,
            title: t('New quote'),
            description: t('Price and terms, as a PDF'),
            icon: <File />,
            tile: 'bg-accent-quote text-accent-quote-foreground',
          },
          {
            key: 'log-personal',
            type: 'personal' as CreateEventType,
            title: t('New personal gig'),
            description: t('Yours, outside the band'),
            icon: <User />,
            tile: 'bg-accent-personal text-accent-personal-foreground',
          },
        ]
      : []),
    // Into the band's repertoire; a member suggests it; with no band, into My songs.
    ...(!isSolo || mySongs
      ? [{
          key: 'song',
          type: 'song' as CreateEventType,
          title: isSolo || isAdmin ? t('New song') : t('Suggest a song'),
          description: isSolo ? t('Into My songs') : isAdmin ? t('Into the band’s repertoire') : t('The band’s admins decide'),
          icon: <FileMusic />,
          tile: 'bg-white text-black',
        }]
      : []),
    // Days off are for the bands to see (walk C7): with none, there is nobody to tell.
    ...(!isSolo
      ? [{
          key: 'away',
          type: 'away' as CreateEventType,
          title: t('Away'),
          description: t('Days you can’t play'),
          icon: <Plane />,
          tile: 'bg-sheet-foreground/20 text-sheet-foreground',
        }]
      : []),
  ];

  return (
    <>
      {/* Create menu (Figma "Home / Create menu"): dark sheet that sits under
          the nav bar, so the FAB turns into its close button. */}
      <BwSheet
        open={isPlusMenuOpen}
        onClose={() => setIsPlusMenuOpen(false)}
        overline={t('Start')}
        title={t('Create')}
        // Bottom bar: just under the bar (z-80). Duo rail: above the detail
        // panes, still under the rail (z-190).
        // Tablet: a popover above the create button; over the detail panes
        // (z-90…101) in two panes, still under the bar (z-103).
        zIndex={rail ? 150 : labelled && twoPane ? 102 : 79}
        navAnchor={labelled}
      >
        <div className="flex flex-col gap-3">
          {createOptions.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => {
                haptic.tap();
                onCreateEvent(option.type);
                setIsPlusMenuOpen(false);
              }}
              className={cn(
                'w-full flex items-center gap-4 p-3 rounded-[16px] bg-sheet-foreground/[0.08] text-left text-sheet-foreground',
                'active:scale-[0.99] transition-[transform,opacity] cursor-pointer',
              )}
            >
              <span
                className={cn(
                  'w-[52px] h-[52px] rounded-full flex items-center justify-center shrink-0 [&_svg]:w-6 [&_svg]:h-6',
                  option.tile,
                )}
              >
                {option.icon}
              </span>
              <span className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="bw-h3">{option.title}</span>
                <span className="bw-body-sm text-sheet-foreground/85">{option.description}</span>
              </span>
              <ArrowUpRight className="w-5 h-5 shrink-0" aria-hidden />
            </button>
          ))}
        </div>
        {/* Clearance for the floating bottom bar that stays above the sheet */}
        {!rail && !labelled && <div aria-hidden="true" className="h-[104px]" />}
      </BwSheet>

      {dock ? (
        <motion.div
          data-bw-nav-docked={dock}
          data-tour-bar=""
          className={cn(
            'bw-nav-bar fixed z-[80] select-none [-webkit-touch-callout:none]',
            'bg-white dark:bg-[#1E1E1E] border-border',
            dock === 'left'
              ? 'top-0 bottom-0 left-0 w-[84px] border-r flex flex-col items-center gap-1.5 px-1 overflow-y-auto overflow-x-hidden [scrollbar-width:none]'
              : 'bottom-0 left-0 right-0 border-t flex items-center justify-around gap-2 px-6 pt-[18px]',
          )}
          style={
            dock === 'left'
              ? { paddingTop: 'calc(var(--safe-top, 0px) + 40px)', paddingBottom: 'calc(var(--safe-bottom, 0px) + 20px)' }
              : { paddingBottom: 'max(18px, var(--safe-bottom, 0px))' }
          }
          animate={dock === 'left' ? { x: isHidden ? -120 : 0, opacity: isHidden ? 0 : 1 } : { y: isHidden ? 200 : 0, opacity: isHidden ? 0 : 1 }}
          transition={{ duration: 0.3, ease: 'easeInOut' }}
        >
          {leftTabs.map((tab) => (
            <NavTab key={tab.key} tabKey={tab.key} label={tab.label} icon={tab.icon} isActive={tab.isActive} badgeCount={tab.badgeCount} onClick={tab.onClick} isScrollingDown={false} labelled railTile={dock === 'left'} />
          ))}
          {plusButton(cn('relative shrink-0 w-[52px] h-[52px]', dock === 'left' && 'my-1.5'))}
          {rightTabs.map((tab) => (
            <NavTab key={tab.key} tabKey={tab.key} label={tab.label} icon={tab.icon} isActive={tab.isActive} badgeCount={tab.badgeCount} onClick={tab.onClick} isScrollingDown={false} labelled railTile={dock === 'left'} />
          ))}
        </motion.div>
      ) : rail ? (
        <DuoRail
          tabs={tabs.filter((tab) => tab.key !== 'Settings')}
          isPlusMenuOpen={isPlusMenuOpen}
          onPlus={() => {
            haptic.tap();
            setIsPlusMenuOpen(!isPlusMenuOpen);
          }}
          isProfileOpen={isIdentityOpen}
          profileLit={isSettingsActive}
          profileLocked={railProfileLocked}
          onProfile={() => {
            if (isPlusMenuOpen) setIsPlusMenuOpen(false);
            if (onRailProfile) onRailProfile();
            else if (toggleIdentity) toggleIdentity();
            else toggleControlDeck?.();
          }}
          showTabs={!isHidden}
        />
      ) : (
      /* Main Bar Centering Wrapper */
      <motion.div
        className="bw-nav-bar fixed bottom-0 left-0 right-0 z-[80] flex justify-center pointer-events-none select-none [-webkit-touch-callout:none]"
        style={{ paddingBottom: labelled ? 'calc(var(--safe-bottom) + 24px)' : 'calc(var(--safe-bottom) + 20px)' }}
        animate={{ y: isHidden ? 200 : 0, opacity: isHidden ? 0 : 1 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
      >
        <motion.div
          ref={navRef}
          data-tour-bar=""
          className={cn(
            'pointer-events-auto relative flex items-center justify-between rounded-full origin-bottom',
            // Solid: the page's words read through the labels.
            'bg-white dark:bg-sheet border border-border',
            labelled
              ? 'h-16 px-2.5 gap-1 shadow-[0_10px_30px_rgba(0,0,0,0.10)]'
              : 'h-[60px] w-[calc(100%-32px)] max-[359px]:w-[calc(100%-16px)] max-w-[420px] px-1',
          )}
          animate={{ scale: isShrunk ? 0.9 : 1 }}
          transition={SPRING}
          style={{
            willChange: 'transform',
            ...({ '--side-letters': sideLetters } as React.CSSProperties),
          }}
        >
          {/* Each side is a half of the bar, with two tabs or one (no Chat with no band): the + stays in the middle. */}
          <TabGroup grouped={!labelled}>
            {leftTabs.map((tab) => (
              <NavTab key={tab.key} tabKey={tab.key} label={tab.label} icon={tab.icon} isActive={tab.isActive} badgeCount={tab.badgeCount} onClick={tab.onClick} isScrollingDown={isShrunk} labelled={labelled} />
            ))}
          </TabGroup>

          <div className={cn('relative z-10 h-11 flex items-center justify-center', labelled ? 'w-[76px]' : 'w-[60px]')}>
            {plusButton(labelled ? 'absolute -top-[20px] w-16 h-16' : 'absolute -top-[24px] w-[60px] h-[60px]')}
          </div>

          <TabGroup grouped={!labelled}>
            {rightTabs.map((tab) => (
              <NavTab key={tab.key} tabKey={tab.key} label={tab.label} icon={tab.icon} isActive={tab.isActive} badgeCount={tab.badgeCount} onClick={tab.onClick} isScrollingDown={isShrunk} labelled={labelled} />
            ))}
          </TabGroup>
        </motion.div>
      </motion.div>
      )}
    </>
  );
};

export default BottomNavigation;