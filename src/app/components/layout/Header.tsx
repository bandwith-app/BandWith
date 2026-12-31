import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ChevronDown, 
  Bell,
  Search,
  Edit,
} from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { MARK_AT_THE_EDGE, OfflineDot, useOfflineNamed } from '@/app/components/bw/OfflineDot';
import { cn } from '@/app/components/ui/utils';
import { Band } from '@/app/data/bands';
import { TabName } from '@/app/types';
import { useAuth } from '@/lib/AuthContext';
import { RailHeaderActions, useRailOwnsChrome } from '@/lib/railActions';
import { HEADER_SPRING, durations } from '@/styles/motion';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { primeKeyboard } from '@/lib/keyboardSafeTap';
import { personInitials } from '@/lib/personName';
import { useT } from '@/lib/i18n';
import { badgeText, unreadName, withVisibleText } from '@/lib/a11yNames';
import { longestWord } from '@/lib/textScale';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';


/**
 * A band's name too long for one line at 20 px: two lines, then more, smaller.
 * Never cut for a name of normal length, in the narrowest column too (iPad on its side).
 */
const NAME_LINES = [{ size: 20, lines: 2 }, { size: 18, lines: 2 }, { size: 16, lines: 2 }, { size: 16, lines: 3 }, { size: 13, lines: 4 }] as const;

/** Room the header's round buttons take on the right: `n` of 44 px, 8 apart, plus 8 px before the title. */
const headerButtonsRoom = (n: number) => n * 44 + Math.max(0, n - 1) * 8 + 8;

/** The Calendar title: Display/LG, then the header's own steps. */
const CALENDAR_TITLE = [44, ...FIT.header] as const;

export { HEADER_SPRING };

interface HeaderProps {
  activeTab: TabName;
  selectedBand: Band;
  bands: Band[];
  onOpenBandSwitcher: () => void;
  filteredEventsCount: number;
  totalEventsCount: number;
  eventView: 'list' | 'calendar';
  setEventView: (view: 'list' | 'calendar') => void;
  onCreateEvent: () => void;
  onOpenIdentity: () => void;
  onOpenNotifications?: () => void;
  unreadCount: number;
  isHidden: boolean;
  /** A full page stands over it (the Band page): out of reach. */
  covered?: boolean;
  isScrolled?: boolean;
  /** The account may not use band features (`!useBandFeatures()`, src/lib/bandFeatures.ts): no band role and no band switcher. */
  isSolo?: boolean;
  /** Two columns, a page with its own action open beside the list: that one is the lime button (ASPETTO, Dec 27). */
  pageBeside?: boolean;
  /** Chat: the page shows "Start a conversation" with its own New chat, so this one is left out. */
  newChatBelow?: boolean;
  /** Under the title, on the iPhone Duo as a laptop: what fills the Display (Chat: its first chat). */
  display?: React.ReactNode;
}


/** The Chat page's one action, with its words; a long one (French) goes on two lines. Its icon is not a "+": that one is the menu's. */
const NewChatButton: React.FC<{ outlined?: boolean }> = ({ outlined = false }) => {
  const t = useT();
  const { name, off } = useOfflineNamed(t('New chat'), true);
  return (
    <PillButton
      variant={outlined ? 'outline' : 'primary'}
      size="md"
      fullWidth={false}
      icon={<Edit className="w-[18px] h-[18px] shrink-0" />}
      aria-label={name}
      onClick={() => window.dispatchEvent(new CustomEvent('bw:new-chat'))}
      data-new-chat
      className="min-w-0 whitespace-normal text-left leading-none"
    >
      {t('New chat')}
      {off && <OfflineDot className={MARK_AT_THE_EDGE} />}
    </PillButton>
  );
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  selectedBand,
  bands,
  onOpenBandSwitcher,
  filteredEventsCount: _filteredEventsCount,
  totalEventsCount: _totalEventsCount,
  onOpenIdentity,
  onOpenNotifications,
  unreadCount,
  isHidden,
  covered,
  isScrolled = false,
  isSolo = false,
  pageBeside = false,
  newChatBelow = false,
  display,
}) => {
  const { profile } = useAuth();
  const t = useT();
  const notificationsLabel = unreadName(t, t('Notifications'), unreadCount);
  // iPhone Duo: search and the profile live in the side rail (Figma "Duo/Side Actions").
  const railOwnsChrome = useRailOwnsChrome();
  
  // Calculate initials from actual profile or fallback
  const getInitials = () => {
    if (profile?.full_name) {
      const parts = profile.full_name.split(' ');
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      }
      return profile.full_name.substring(0, 2).toUpperCase();
    }
    
    return personInitials(profile); // '?' with no name or email yet
  };

  const initials = getInitials();
  const identity = useOfflineNamed(withVisibleText(initials, t('Open Identity and Account Hub')));

  // Long band names step down 36 → 30 → 24 → 20 (Figma: Fit Text / Header)
  // to fit beside the bell and avatar; only past 20px do they truncate.

  // 3D Welcome Flip: Initials -> Photo once when HomeView opens; flips back and forth on hover
  const [isFlipped, setIsFlipped] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (activeTab === 'Home' && profile?.avatar_url) {
      setIsFlipped(false);
      const timer = setTimeout(() => {
        setIsFlipped(true);
      }, 1100);
      return () => clearTimeout(timer);
    } else if (profile?.avatar_url) {
      setIsFlipped(true);
    }
  }, [activeTab, profile?.avatar_url]);

  const targetRotation = (() => {
    if (!profile?.avatar_url) return 0;
    const showPicture = isFlipped ? !isHovered : isHovered;
    return showPicture ? 180 : 0;
  })();

  // No band: nothing to switch between (a band is created from Settings).
  // A-13: everyone in a band opens the sheet (it has Join a band and New band).
  const canSwitchBands = !isSolo && bands.length > 0;

  const expandedContentHeight = (activeTab === 'Chat' || activeTab === 'Events') ? 72 : 92;
  // Scrolled: as big as "VELVET STATIC" at 36 × 0.52; a name already small stays readable.
  const [nameStep, setNameStep] = useState<{ size: number; lines: number }>({ size: FIT.header[0], lines: 1 });
  const nameScale = nameStep.lines > 1 ? (nameStep.lines > 2 ? 0.88 : 32 / (nameStep.size * nameStep.lines)) : Math.min(1, 18.72 / nameStep.size);
  // Three lines or more: a little taller, so the last one is whole.
  const nameOver = activeTab === 'Chat' || activeTab === 'Events' || nameStep.lines < 3 ? 0 : Math.max(0, Math.ceil(nameStep.size * 0.92 * nameStep.lines * nameScale - 33));
  const collapsedContentHeight = 54 + nameOver;
  /** What the title leaves to the header's buttons. */
  const headRoom = railOwnsChrome ? 104 : headerButtonsRoom(activeTab === 'Home' ? 3 : 2);

  return (
    <motion.header 
      // `inert` as an attribute: React 18 doesn't know it as a prop.
      {...((covered ? { inert: '' } : {}) as object)}
      className={cn(
        "sticky top-0 z-40 -mx-4 px-4 select-none transition-[background-color,border-color,box-shadow] duration-200",
        isScrolled 
          ? "bg-background"
          : "bg-background/80 backdrop-blur-md"
      )}
      animate={{ 
        opacity: isHidden ? 0 : 1, 
        y: isHidden ? -20 : 0 
      }}
      transition={HEADER_SPRING}
      style={{ 
        paddingTop: 'calc(var(--safe-top) + 12px)',
        paddingBottom: '12px',
        marginBottom: '16px',
        pointerEvents: isHidden ? 'none' : 'auto',
        overflowAnchor: 'none',
      }}
    >
      <motion.div
        initial={false}
        animate={{
          height: isScrolled ? collapsedContentHeight : expandedContentHeight,
        }}
        transition={HEADER_SPRING}
        // The phone's larger text (src/styles/large-text.css): as tall as its words.
        data-home-head={activeTab === 'Chat' || activeTab === 'Events' ? undefined : ''}
        data-tab-head={activeTab === 'Chat' || activeTab === 'Events' ? '' : undefined}
        style={{ willChange: 'height' }}
        className="relative w-full overflow-hidden"
      >
          {/* ═══ LEFT: Single Unified Morphing Title Lockup (Zero duplicate DOM nodes) ═══ */}
          {activeTab === 'Chat' ? (
            <div className="flex flex-col gap-1 pr-[56px]">
              {/* No line above: the chats are of all your bands. Its room stays, so the title is where Calendar's and Home's are. */}
              <span aria-hidden className="h-[13px]" />
              <motion.h1
                initial={false}
                animate={{
                  scale: isScrolled ? 0.52 : 1,
                  y: isScrolled ? -12 : 0,
                }}
                transition={HEADER_SPRING}
                style={{ willChange: 'transform', '--longest': longestWord(t('Chat')) } as React.CSSProperties}
                data-head-part
                data-chat-title
                className="bw-display-lg text-foreground origin-top-left"
              >
                {t('Chat')}
              </motion.h1>
            </div>
          ) : activeTab === 'Events' ? (
            /* Figma "Calendar" Kicker: overline above the Display/LG title */
            <div className="flex flex-col gap-1 min-w-0" style={{ paddingRight: headRoom }}>
              <motion.span
                initial={false}
                animate={{
                  y: isScrolled ? -6 : 0,
                  opacity: isScrolled ? 0 : 1,
                }}
                transition={HEADER_SPRING}
                style={{ willChange: 'transform, opacity' }}
                data-head-part
                className="flex items-center gap-1.5 min-w-0 h-[15px] leading-none origin-top-left"
              >
                {/* Band eyebrow: which band's calendar this is, at a glance. */}
                <span className="bw-label-md text-foreground font-semibold truncate">{selectedBand.name}</span>
              </motion.span>
              <motion.div
                initial={false}
                animate={{
                  scale: isScrolled ? 0.52 : 1,
                  y: isScrolled ? -12 : 0,
                }}
                transition={HEADER_SPRING}
                data-head-part
                className="origin-top-left"
                style={{ willChange: 'transform' }}
              >
                {/* Fitted to what the two buttons leave of this pane (it ran under Help at 360 px in four languages, and on the 1024 tablet). */}
                <FitText as="h1" text={t('Calendar')} sizes={CALENDAR_TITLE} maxLines={1} wholeWords className="bw-display-lg text-foreground" />
              </motion.div>
            </div>
          ) : (
            // The title fits in what the header's buttons leave it (44 px each, 8 apart, 8 of air):
            // Home has three with its "?" (simulator gate 12-18: the band name ran under it at 412 px).
            <div className="flex flex-col min-w-0" style={{ paddingRight: headRoom, '--head-room': `${headRoom}px` } as React.CSSProperties}>
              {/* Role: words, no dot (red is for what is wrong, lime for the action and what is live). */}
              <motion.div
                data-head-part
                initial={false}
                animate={{
                  y: isScrolled ? 4 : 0,
                  scale: isScrolled ? 0.9 : 1,
                }}
                transition={HEADER_SPRING}
                style={{ willChange: 'transform' }}
                className="flex items-center gap-1.5 h-[14px] origin-top-left"
              >
                <span className="bw-label-sm text-muted-foreground leading-none">
                  {isSolo ? t('Solo schedule') : selectedBand.role === 'ADMIN' ? t('Admin') : t('Member')}
                </span>
              </motion.div>

              {/* Band Title + Switcher */}
              {canSwitchBands ? (
                <button 
                  type="button"
                  onClick={onOpenBandSwitcher}
                  className="text-left outline-none group cursor-pointer flex flex-col"
                >
                  <motion.div
                    data-head-part
                    initial={false}
                    animate={{
                      scale: isScrolled ? nameScale : 1,
                      y: isScrolled ? 6 : 5,
                    }}
                    transition={HEADER_SPRING}
                    style={{ willChange: 'transform' }}
                    className="flex items-center gap-2 origin-top-left"
                  >
                    <FitText
                      as="h1"
                      text={selectedBand.name}
                      sizes={FIT.header}
                      thenLines={NAME_LINES}
                      onStep={setNameStep}
                      hug
                      maxLines={1}
                      data-head-name=""
                      style={{ '--longest': longestWord(selectedBand.name) } as React.CSSProperties}
                      className="bw-display text-foreground max-w-[260px] group-hover:text-foreground/75 transition-colors"
                    />
                    <motion.div
                      data-head-chevron
                      initial={false}
                      animate={{
                        opacity: isScrolled ? 1 : 0,
                        scale: isScrolled ? 0.83 / nameScale : 0.8,
                      }}
                      transition={HEADER_SPRING}
                      style={{ willChange: 'transform, opacity' }}
                      className="text-muted-foreground shrink-0"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </motion.div>
                  </motion.div>

                  <motion.div
                    data-head-switch
                    initial={false}
                    animate={{
                      y: isScrolled ? -14 : 11,
                      opacity: isScrolled ? 0 : 1,
                    }}
                    transition={HEADER_SPRING}
                    style={{ 
                      pointerEvents: isScrolled ? 'none' : 'auto',
                      willChange: 'transform, opacity',
                    }}
                    className="flex items-center gap-1.5 text-muted-foreground group-hover:text-foreground transition-colors origin-top-left"
                  >
                    <span className="bw-label-sm leading-none">{t('Switch band')}</span>
                    <ChevronDown className="w-3 h-3 transition-transform group-hover:translate-y-0.5" />
                  </motion.div>
                </button>
              ) : (
                <motion.div
                  data-head-part
                  initial={false}
                  animate={{
                    scale: isScrolled ? nameScale : 1,
                    y: isScrolled ? 6 : 5,
                  }}
                  transition={HEADER_SPRING}
                  className="origin-top-left"
                  style={{ willChange: 'transform' }}
                >
                  <FitText
                    as="h1"
                    text={selectedBand.name}
                    sizes={FIT.header}
                    thenLines={NAME_LINES}
                    onStep={setNameStep}
                    maxLines={1}
                    data-head-name=""
                    style={{ '--longest': longestWord(selectedBand.name) } as React.CSSProperties}
                    className="bw-display text-foreground max-w-[260px]"
                  />
                </motion.div>
              )}
            </div>
          )}

          {/* iPhone Duo: the header's actions join the side rail (Figma "Duo/Side Actions"). */}
          {railOwnsChrome && (
            <RailHeaderActions base>
              <AcademyHelpButton
                article={activeTab === 'Chat' ? 'the-chat-inbox' : activeTab === 'Events' ? 'calendar-overview' : 'home-screen'}
              />
              {activeTab === 'Chat' || activeTab === 'Events' ? null : (
                <IconButton
                  // The rail adds the badge's count to the name itself
                  // ("Notifications, 3 unread"): with it here too it was read twice.
                  label={t('Notifications')}
                  variant="ghost"
                  icon={<Bell />}
                  railBadge={unreadCount}
                  onClick={onOpenNotifications}
                />
              )}
            </RailHeaderActions>
          )}

          {/* ═══ RIGHT: Stationary Bell & Identity Actions (Pinned at top-right, 0px vertical shift) ═══ */}
          {/* The Duo's rail holds icons only: this one keeps its words, in the page. */}
          {railOwnsChrome && activeTab === 'Chat' && !newChatBelow && (
            <div data-tab-actions className="absolute top-[3px] right-0 left-[124px] flex justify-end z-20"><NewChatButton outlined={pageBeside} /></div>
          )}
          {!railOwnsChrome && <div data-tab-actions={activeTab === 'Chat' ? '' : undefined} className={cn('absolute top-[3px] right-0 flex items-center gap-2 z-20', activeTab === 'Chat' && 'left-[124px] justify-end')}>
            {/* "?" opens the Academy guide for the tab; Home too, as on the Duo rail (UX audit A-14). */}
            {(activeTab === 'Chat' || activeTab === 'Events' || activeTab === 'Home') && (
              <AcademyHelpButton article={activeTab === 'Chat' ? 'the-chat-inbox' : activeTab === 'Events' ? 'calendar-overview' : 'home-screen'} />
            )}
            {activeTab === 'Chat' ? (
              newChatBelow ? null : <NewChatButton outlined={pageBeside} />
            ) : activeTab === 'Events' ? (
              /* Figma "Calendar": a single Outline search button opens "Search events" */
              railOwnsChrome ? null : <IconButton
                label={t('Search events')}
                icon={<Search />}
                onClick={() => {
                  primeKeyboard(); // keyboard up with the tap; the search field takes the focus
                  window.dispatchEvent(new CustomEvent('bw:open-event-search'));
                }}
                offlineMark="edge"
              />
            ) : (
            <>
            {/* Bell / Notifications */}
            <motion.button 
              type="button"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={onOpenNotifications}
              aria-label={notificationsLabel}
              className="relative shrink-0 w-11 h-11 rounded-full border-[1.5px] border-foreground text-foreground flex items-center justify-center transition-colors hover:bg-foreground/[0.08] focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground cursor-pointer"
            >
              <Bell className="w-5 h-5 text-foreground" />
              <AnimatePresence>
                {unreadCount > 0 && (
                  <motion.div 
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    data-held-size
                    style={{ '--held-size': '11px' } as React.CSSProperties}
                    className="absolute -top-0.5 left-[26px] min-w-[20px] h-5 px-1 rounded-full bg-destructive-solid text-white text-[12px] font-bold leading-none flex items-center justify-center border-2 border-background z-30"
                  >
                    {badgeText(unreadCount)}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.button>

            {/* Identity Trigger with 3D Welcome Flip */}
            {!railOwnsChrome && <motion.button 
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              onClick={onOpenIdentity}
              onMouseEnter={() => setIsHovered(true)}
              onMouseLeave={() => setIsHovered(false)}
              // The initials show on its face (a second on Home, and on hover): they
              // are part of its name.
              aria-label={identity.name}
              data-held-size
              style={{ '--held-size': '18px' } as React.CSSProperties}
              className="relative shrink-0 w-11 h-11 rounded-full bg-white border-[1.5px] border-border text-black flex items-center justify-center bw-h3 transition-colors focus:outline-none cursor-pointer"
            >
              {profile?.avatar_url ? (
                <div 
                  className="w-full h-full relative rounded-full overflow-hidden" 
                  style={{ perspective: 600 }}
                >
                  <motion.div
                    className="w-full h-full relative"
                    style={{ transformStyle: 'preserve-3d' }}
                    animate={{ rotateY: targetRotation }}
                    transition={{ duration: durations.slow, ease: [0.34, 1.25, 0.64, 1] }}
                  >
                    {/* Front Face: Initials */}
                    <div 
                      data-held-size
                      className="absolute inset-0 flex items-center justify-center bw-h3 select-none"
                      style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', '--held-size': '18px' } as React.CSSProperties}
                    >
                      {initials}
                    </div>

                    {/* Back Face: Profile Photo */}
                    <div 
                      className="absolute inset-0 rounded-full overflow-hidden"
                      style={{ 
                        backfaceVisibility: 'hidden', 
                        WebkitBackfaceVisibility: 'hidden',
                        transform: 'rotateY(180deg)' 
                      }}
                    >
                      <img 
                        src={profile.avatar_url} 
                        alt={t('Profile')} 
                        className="w-full h-full object-cover select-none pointer-events-none" 
                      />
                    </div>
                  </motion.div>
                </div>
              ) : (
                initials
              )}
              {identity.off && <OfflineDot className={MARK_AT_THE_EDGE} />}
            </motion.button>}
            </>
            )}
          </div>}
        </motion.div>
        {display}
    </motion.header>
  );
};
