import React from 'react';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { useBandFlag } from '@/lib/flags';
import { isAsk, myNoteState, type RehearsalNote } from '@/lib/rehearsalNotes';
import { songNotes } from '@/lib/toPractise';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import { useAskedBy, useIdeaOf } from '@/app/components/songs/useAskedBy';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { watchSize } from '@/lib/watchSize';

/**
 * Somebody asked me to practice this song, or I keep it for myself: one line in the song's menu, who and
 * their words, with its button. Both on the same song: both lines, theirs first, each with its own. It comes and goes with the menu, so the page itself stays only the song.
 */
export const AskedLine: React.FC<{ songId: string; bandId: string }> = ({ songId, bandId }) => {
  const t = useT();
  const userId = useOptionalAuth()?.user?.id;
  const on = useBandFlag(bandId, 'rehearsal_notes');
  const { notes, practised } = useBandNotes(bandId, userId, on);
  const askedBy = useAskedBy();
  const ideaOf = useIdeaOf(userId);
  /** Marked here: it stays for this visit, to take it back. */
  const [here, setHere] = React.useState<ReadonlySet<string>>(new Set());
  // Over the song, the menu is taller by this line: the page keeps as much room above its first words, so none is ever under it.
  const [box, setBox] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    const page = box?.closest<HTMLElement>('[data-testid="song-reading"]');
    if (!box || !page) return;
    const stop = watchSize(box, () => page.style.setProperty('--asked-h', `${box.offsetHeight}px`));
    return () => {
      stop();
      page.style.removeProperty('--asked-h');
    };
  }, [box]);
  if (!on) return null;
  const asks = songNotes(notes, songId, userId).filter(
    (n) => isAsk(n) && n.assignees.some((a) => a.userId === userId) && (myNoteState(n, userId) !== 'practised' || here.has(n.id)),
  );
  // One of each sort at most (oneAskEach).
  const lines = [...asks.filter((n) => !n.onlyMe), ...asks.filter((n) => n.onlyMe)];
  if (!lines.length) return null;
  const line = (note: RehearsalNote) => {
    const done = myNoteState(note, userId) === 'practised';
    const who = [askedBy(note), ideaOf(note), lines.length > 1 && note.onlyMe && t('For you')].filter(Boolean).join(' · ');
    return (
      <div key={note.id} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        <p className="flex-[1_1_10em] min-w-0 max-h-24 overflow-y-auto bw-body-sm break-words">
          {who && <span className="font-semibold">{who}: </span>}
          {note.body || t('Practice this song')}
        </p>
        <button
          type="button"
          aria-pressed={done}
          onClick={() => {
            haptic.tap();
            setHere((was) => new Set([...was, note.id]));
            practised(note.id, !done);
          }}
          className={cn('shrink-0 min-h-11 px-3 rounded-full flex items-center gap-1.5 bw-label-sm whitespace-nowrap border', done ? 'bg-foreground text-background border-foreground' : 'border-border')}
        >
          {done && <Check className="w-4 h-4" aria-hidden />} {done ? t('Practiced') : t('Mark practiced')}
        </button>
      </div>
    );
  };
  return <div ref={setBox} data-asked className="px-4 pb-2 flex flex-col gap-2">{lines.map(line)}</div>;
};
