import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { PillButton, Selector } from '@/app/components/bw';
import { ScreenHeader } from '@/app/components/bw/Screen';
import { ChevronRight, Eye, EyeOff } from '@/app/components/icons';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useSystemBack } from '@/lib/backStack';
import { raiseAsPanesArrive } from '@/lib/raiseLayer';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useOptionalBand } from '@/lib/BandContext';
import { markPlaceSeen } from '@/lib/whatsNew';
import { useBandFlag } from '@/lib/flags';
import { isAsk } from '@/lib/rehearsalNotes';
import { useSongPageV2 } from '@/lib/songPageV2';
import { leadNote, splitHidden, toPractise, type PractiseGroup } from '@/lib/toPractise';
import { closeToPractise, openToPractise, showToPractise, useToPractisePage, type PractiseFilter } from '@/lib/toPractisePage';
import { openPracticeSong } from '@/lib/practiceOpen';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import { BAND_NOTES_CHANGED, useBandNotes } from '@/app/components/event/useBandNotes';
import { PractiseNoteRow, notesCount, shortDay } from './ToPractiseCard';
import { useAskedBy } from '@/app/components/songs/useAskedBy';
import { useCardOpen } from '@/app/hooks/useCardOpen';
import { useMusicPage } from '@/lib/musicPlace';
import { MiniPlayerEndSpacer } from '@/app/components/ui/MiniPlayerEndSpacer';
import { EmptyState } from '@/app/components/ui/EmptyState';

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
  useLeavesWithList(open, closeToPractise);
  // A song practiced from this list plays on while the list is here.
  useMusicPage(page ? 'practise' : null, { again: () => openToPractise(page?.filter, page?.bandId) });
  return createPortal(
    <AnimatePresence>{page && <PractiseScreen key="to-practise" filter={page.filter} bandId={page.bandId} />}</AnimatePresence>,
    document.body,
  );
};

const PractiseScreen: React.FC<{ filter: PractiseFilter; bandId?: string | null }> = ({ filter, bandId: forBand }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const band = useOptionalBand();
  const bandId = forBand ?? band?.selectedBand?.id ?? null;
  const bandName = band?.bands?.find((b) => b.id === bandId)?.name ?? (band?.selectedBand?.id === bandId ? band?.selectedBand?.name : undefined);
  const on = useBandFlag(bandId, 'rehearsal_notes');
  const { notes, hidden, practised, hide, loaded, unread } = useBandNotes(bandId, userId, on);
  const songPages = useSongPageV2();
  const again = () => window.dispatchEvent(new CustomEvent(BAND_NOTES_CHANGED, { detail: { bandId } }));
  useBackOnline(again, !!unread);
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
  const probe = useRef<HTMLSpanElement>(null);
  // Reopened while it still slides away (Back to it), it is the same page: over them again.
  const present = useIsPresent();
  useEffect(() => (present ? raiseAsPanesArrive(probe.current) : undefined), [present]);
  const openSong = (g: PractiseGroup) => {
    if (!bandId) return;
    // The song opens over this list at once (loading, then the song; offline, the copy on this
    // phone; or why not, with Try again): closing it comes back here (case 57).
    void openPracticeSong(g.songId, bandId, { title: g.title, userId, page: songPages });
  };

  const askedBy = useAskedBy();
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
      <ScreenHeader pane onBack={closeToPractise} overline={bandName} title={t('To practice')}>
        <div className="flex flex-wrap gap-2 pb-1" role="group" aria-label={t('Show', { context: 'choose' })}>
          <Selector size="md" selected={filter === 'home'} onClick={() => showToPractise('home')} count={lists.home.length}>
            {t('On Home')}
          </Selector>
          <Selector size="md" selected={filter === 'hidden'} onClick={() => showToPractise('hidden')} count={lists.hidden.length}>
            {t('Hidden')}
          </Selector>
        </div>
      </ScreenHeader>
      <div className="flex flex-col gap-3 px-4 pt-3 w-full" style={{ paddingBottom: 'calc(var(--safe-bottom) + 32px)' }}>
        {loaded && unread && shown.length === 0 && (
          <LoadFailed message={t('Couldn’t load the notes from rehearsals')} onRetry={again} />
        )}
        {loaded && !unread && shown.length === 0 && (
          filter === 'home' ? (
            <EmptyState title={t('Nothing to practice')}>{t('Songs you or an admin choose to practice, and notes from rehearsals, show here.')}</EmptyState>
          ) : (
            <EmptyState title={t('No hidden songs')}>{t('Hide a song from Home and it waits here.')}</EmptyState>
          )
        )}
        {shown.map((g) => {
          const title = g.title ?? t('Song');
          const ids = g.notes.map((n) => n.id);
          const lead = leadNote(g.notes);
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
                    {lead.onlyMe ? t('Only you see this') : isAsk(lead) ? (askedBy(lead) ? t('{name} asks you to practice it', { name: askedBy(lead)! }) : t('An admin asks you to practice it')) : `${notesCount(g.notes.filter((n) => !n.onlyMe).length, t)} · ${t('From the rehearsal of {date}', { date: shortDay(lead.date) })}`}
                  </span>
                </span>
                <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
              </button>
              <ul className="flex flex-col divide-y divide-border">
                {g.notes.map((n) => (
                  <PractiseNoteRow key={n.id} askerSaid={n === lead && isAsk(n)} note={n} userId={userId} onPractised={onPractised} />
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
