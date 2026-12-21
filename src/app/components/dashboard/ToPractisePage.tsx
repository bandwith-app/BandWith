import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { PillButton, Selector } from '@/app/components/bw';
import { Card, ScreenHeader } from '@/app/components/bw/Screen';
import { ChevronRight, Eye, EyeOff, StickyNote } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useSystemBack } from '@/lib/backStack';
import { raiseAboveOpenPanes } from '@/lib/raiseLayer';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { markPlaceSeen } from '@/lib/whatsNew';
import { useBandFlag } from '@/lib/flags';
import { splitHidden, toPractise, type PractiseGroup } from '@/lib/toPractise';
import { closeToPractise, useToPractisePage, type PractiseFilter } from '@/lib/toPractisePage';
import { openPracticeSong } from '@/lib/practiceOpen';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import { PractiseNoteRow, notesCount, shortDay } from './ToPractiseCard';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { MiniPlayerEndSpacer } from '@/app/components/ui/MiniPlayerEndSpacer';

/** A song's card: a tap anywhere on it opens the song (Practiced and Hide keep theirs). */
const SongSection: React.FC<{ title: string; onOpen: () => void; children: React.ReactNode }> = ({ title, onOpen, children }) => {
  const card = useCardOpen(onOpen);
  return (
    <section {...card} aria-label={title} className="rounded-[24px] p-4 flex flex-col gap-2 bg-card text-card-foreground min-w-0" data-testid="to-practise-song">
      {children}
    </section>
  );
};

/**
 * To practice (plan live v2 Q4): every song with open rehearsal notes for me
 * or the band. "On Home" is what my Home lists; "Hidden" what I took off it
 * ("Show on Home" brings it back). Practised is ticked here. A
 * `bw-pane-detail`: full screen on a phone and the closed Duo, the trailing
 * page on the open Duo and iPad. Mounted once (AuthenticatedApp), opened
 * with openToPractise().
 */
export const ToPractisePage: React.FC = () => {
  const page = useToPractisePage();
  const open = !!page;
  useSystemBack(open, () => {
    closeToPractise();
    return true;
  });
  return createPortal(
    <AnimatePresence>{page && <PractiseScreen key="to-practise" initial={page.filter} bandId={page.bandId} />}</AnimatePresence>,
    document.body,
  );
};

const PractiseScreen: React.FC<{ initial: PractiseFilter; bandId?: string | null }> = ({ initial, bandId: forBand }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const band = useOptionalBand();
  const bandId = forBand ?? band?.selectedBand?.id ?? null;
  const bandName = band?.bands?.find((b) => b.id === bandId)?.name ?? (band?.selectedBand?.id === bandId ? band?.selectedBand?.name : undefined);
  const on = useBandFlag(bandId, 'rehearsal_notes');
  const { notes, hidden, practised, hide, loaded } = useBandNotes(bandId, userId, on);
  const [filter, setFilter] = useState<PractiseFilter>(initial);
  // What's new (Part N): the page is opened, its "New" badges go (Home, Repertoire).
  useEffect(() => {
    if (userId) markPlaceSeen(userId, 'to-practise');
  }, [userId]);
  // Ticked Practised here: stays on the page this visit, to take it back.
  const [practisedHere, setPractisedHere] = useState<ReadonlySet<string>>(() => new Set());
  const lists = useMemo(() => splitHidden(toPractise(notes, userId, practisedHere), hidden), [notes, userId, practisedHere, hidden]);
  const shown = filter === 'home' ? lists.home : lists.hidden;
  const onPractised = (id: string, value: boolean) => {
    setPractisedHere((s) => (s.has(id) ? s : new Set(s).add(id)));
    practised(id, value);
  };
  // On the open Duo and iPad, Home opens the first event in the trailing pane
  // once it has loaded: a page opened in that moment would end up under it.
  // Lifted again when a pane shows up in the first moments (later, a pane the
  // person opens is the newer one and stays on top).
  const probe = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const lift = () => raiseAboveOpenPanes(probe.current);
    lift();
    if (typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(lift);
    mo.observe(document.body, { childList: true, subtree: true });
    const stop = window.setTimeout(() => mo.disconnect(), 1500);
    return () => {
      mo.disconnect();
      window.clearTimeout(stop);
    };
  }, []);
  const openSong = (g: PractiseGroup) => {
    if (!bandId) return;
    // The song opens over this list at once (loading, then the song; offline, the copy on this
    // phone; or why not, with Try again): closing it comes back here (case 57).
    void openPracticeSong(g.songId, bandId, { title: g.title, userId });
  };

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      // Laptop pose: scrolls as one (`.bw-fold-form`): the header holds the
      // Display and the songs scroll on the Deck.
      className="bw-pane-detail bw-fold-form fixed inset-0 z-[74] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      role="dialog"
      aria-label={t('To practice')}
    >
      <ScreenHeader pane onBack={closeToPractise} overline={bandName} title={t('To practice')} titleSize="h1">
        <div className="flex flex-wrap gap-2 pb-1" role="group" aria-label={t('Show')}>
          <Selector size="md" selected={filter === 'home'} onClick={() => setFilter('home')} count={lists.home.length}>
            {t('On Home')}
          </Selector>
          <Selector size="md" selected={filter === 'hidden'} onClick={() => setFilter('hidden')} count={lists.hidden.length}>
            {t('Hidden')}
          </Selector>
        </div>
      </ScreenHeader>
      <div className="flex flex-col gap-3 px-4 pt-3 w-full" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
        {loaded && shown.length === 0 && (
          <Card className="items-center text-center py-10 gap-3">
            <StickyNote className="w-9 h-9 text-muted-foreground" aria-hidden />
            <p className="bw-body-md text-muted-foreground max-w-sm">
              {filter === 'home'
                ? t('Nothing to practice. Notes from rehearsals for you or the band show here.')
                : t('No hidden songs. Hide a song from Home and it waits here.')}
            </p>
          </Card>
        )}
        {shown.map((g) => {
          const title = g.title ?? t('Song');
          const ids = g.notes.map((n) => n.id);
          return (
            <SongSection key={g.songId} title={t('To practice · {title}', { title })} onOpen={() => openSong(g)}>
              <button
                type="button"
                data-card-primary
                onClick={() => openSong(g)}
                className="flex items-center justify-between gap-3 min-h-11 text-left min-w-0"
                aria-label={t('Open {title}', { title })}
              >
                <span className="flex flex-col min-w-0">
                  <span className="bw-h3 line-clamp-2 break-words">{title}</span>
                  <span className="bw-label-sm text-muted-foreground">
                    {notesCount(g.notes.length, t)} · {t('From the rehearsal of {date}', { date: shortDay(g.lastDate) })}
                  </span>
                </span>
                <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
              </button>
              <ul className="flex flex-col divide-y divide-border">
                {g.notes.map((n) => (
                  <PractiseNoteRow key={n.id} note={n} userId={userId} onPractised={onPractised} />
                ))}
              </ul>
              <div className="flex">
                <PillButton
                  size="md"
                  variant="outline"
                  fullWidth={false}
                  icon={filter === 'home' ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  aria-label={filter === 'home' ? t('Hide {title} from Home', { title }) : t('Show {title} on Home', { title })}
                  onClick={() => {
                    haptic.tap();
                    hide(ids, filter === 'home');
                  }}
                >
                  {filter === 'home' ? t('Hide from Home') : t('Show on Home')}
                </PillButton>
              </div>
            </SongSection>
          );
        })}
      </div>
      {/* The last song rests above the mini player (12-20 case 26). */}
      <MiniPlayerEndSpacer />
      <span ref={probe} hidden aria-hidden />
    </motion.div>
  );
};
