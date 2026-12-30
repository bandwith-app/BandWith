import React from 'react';
import { Check, EyeOff } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { cn } from '@/app/components/ui/utils';
import { isAsk, myNoteState, type RehearsalNote } from '@/lib/rehearsalNotes';
import type { PractiseGroup } from '@/lib/toPractise';
import { NoteText } from '@/app/components/ui/Accidentals';
import { noteHeadline } from './RehearsalNotes';
import { useAskedBy, useIdeaOf } from '@/app/components/songs/useAskedBy';

/** Songs shown on Home; the rest are counted. */
const MAX_SONGS = 4;

export const shortDay = (date: string) => {
  const d = parseLocalDate(date);
  return isNaN(d.getTime()) ? '' : dateName(d, { day: 'numeric', month: 'short' });
};

/** One note: what, from which rehearsal, and Practised (when it's mine to tick). */
export const PractiseNoteRow: React.FC<{
  note: RehearsalNote;
  userId?: string;
  onPractised?: (id: string, value: boolean) => void;
  /** Who wrote it ("Marco"), when known. */
  author?: string;
  /** The song's lyrics, when at hand: a line's voice part in the headline. */
  lyrics?: string | null;
  /** Who asked is said right above. */
  askerSaid?: boolean;
}> = ({ note, userId, onPractised, author, lyrics, askerSaid }) => {
  const t = useT();
  const mine = note.scope === 'members' && note.assignees.some((a) => a.userId === userId);
  const done = myNoteState(note, userId) === 'practised';
  const headline = noteHeadline(note, t, lyrics);
  const asker = useAskedBy()(note);
  const idea = useIdeaOf(userId)(note);
  return (
    <li className="flex items-center gap-3 min-h-11 py-1" aria-label={headline}>
      <span className="flex flex-col min-w-0 flex-1">
        <span className="bw-body-md min-w-0 break-words"><NoteText text={headline} /></span>
        <span className="bw-body-sm text-muted-foreground">
          {note.body && note.preset && <><NoteText text={note.body} />{' · '}</>}
          {[author ?? (!askerSaid && isAsk(note) && (note.onlyMe ? t('Only you see this') : asker ? t('From {name}', { name: asker }) : t('An admin asks you to practice it'))), idea, shortDay(note.date)].filter(Boolean).join(' · ')}
        </span>
      </span>
      {mine && onPractised && (
        <button
          type="button"
          aria-pressed={done}
          onClick={() => {
            haptic.tap();
            onPractised(note.id, !done);
          }}
          className={cn(
            'flex items-center gap-1.5 min-h-11 px-3 rounded-full bw-label-sm whitespace-nowrap border shrink-0',
            done ? 'bg-foreground text-background border-foreground' : 'border-border',
          )}
        >
          {done && <Check className="w-4 h-4" aria-hidden />} {done ? t('Practiced') : t('Mark practiced')}
        </button>
      )}
    </li>
  );
};

/** "3 notes", "1 note". */
export const notesCount = (n: number, t: ReturnType<typeof useT>) => (n === 1 ? t('1 note') : t('{count} notes', { count: n }));

/**
 * Home "To practice" (plan A3, compact since live v2 Q4): one line per song
 * with open rehearsal notes for me or the band, newest rehearsal first. A
 * song opens its page; "Hide from Home" moves its notes to the To practice
 * page (Hidden), where Practised is ticked. "See all" (the section header)
 * opens that page.
 */
export const ToPractiseCard: React.FC<{
  groups: PractiseGroup[];
  onOpenSong?: (songId: string) => void;
  onHide?: (group: PractiseGroup) => void;
}> = ({ groups, onOpenSong, onHide }) => {
  const t = useT();
  const shown = groups.slice(0, MAX_SONGS);
  const more = groups.length - shown.length;
  return (
    <div className="flex flex-col gap-2 rounded-[24px] px-4 py-2 bg-card text-card-foreground min-w-0">
      <ul className="flex flex-col divide-y divide-border" aria-label={t('To practice')}>
        {shown.map((g) => {
          const title = g.title ?? t('Song');
          return (
            <li key={g.songId} className="flex items-center gap-2 min-h-14 py-1 min-w-0">
              <button
                type="button"
                disabled={!onOpenSong}
                onClick={() => onOpenSong?.(g.songId)}
                className="flex-1 flex items-center gap-2 min-h-11 text-left min-w-0"
                aria-label={t('Open {title}', { title })}
              >
                <span className="flex flex-col min-w-0 flex-1">
                  <span className="bw-label-md min-w-0 truncate">
                    {title}
                    <span className="text-muted-foreground"> · {notesCount(g.notes.length, t)}</span>
                  </span>
                  <span className="bw-body-sm text-muted-foreground truncate">{t('From the rehearsal of {date}', { date: shortDay(g.lastDate) })}</span>
                </span>
              </button>
              {onHide && (
                <button
                  type="button"
                  onClick={() => {
                    haptic.tap();
                    onHide(g);
                  }}
                  aria-label={t('Hide {title} from Home', { title })}
                  className="flex items-center justify-center w-11 h-11 rounded-full shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <EyeOff className="w-5 h-5" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {more > 0 && <span className="bw-body-sm text-muted-foreground pb-1">{t('More songs: {count}', { count: more })}</span>}
    </div>
  );
};
