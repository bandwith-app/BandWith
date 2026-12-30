import { SongWords } from '@/app/components/strong/SongRows';
import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import type { LiveSong } from '@/lib/livePack';
import { liveHeads } from '@/lib/setlistAware';
import { haptic } from '@/lib/haptics';
import { canMarkOk, isForMe, type RehearsalNote } from '@/lib/rehearsalNotes';
import { EarlierRow, type EarlierNotes } from '@/app/components/dashboard/FromLastTime';
import { NoteText } from '@/app/components/ui/Accidentals';
import { noteHeadline } from '@/app/components/dashboard/RehearsalNotes';

/** Songs on the page before "+ 4 more songs". */
const SHOWN = 8;

/**
 * What a rehearsal goes over (2.0): its songs in order, big, each with the
 * notes still open on it. A note from an earlier rehearsal has its buttons
 * here (Practiced, OK); one written for this rehearsal is read here and
 * managed in Rehearsal notes, under it. A song opens its own page.
 */
export const RehearsalSongs: React.FC<{
  songs: LiveSong[];
  /** Open notes from earlier rehearsals on these songs. */
  earlier?: EarlierNotes;
  /** This rehearsal's own notes. */
  notes?: RehearsalNote[];
  userId?: string;
  onOpenSong: (song: LiveSong) => void;
  onMore: () => void;
}> = ({ songs, earlier, notes = [], userId, onOpenSong, onMore }) => {
  const t = useT();
  const noted = (s: LiveSong) =>
    !!s.songId && ((earlier?.notes ?? []).some((n) => n.songId === s.songId) || notes.some((n) => n.songId === s.songId && n.status === 'open'));
  // A song past the eighth is here too when it has a note: that is what the rehearsal is for.
  const shown = songs.filter((s, i) => i < SHOWN || noted(s));
  const more = songs.length - shown.length;
  // The sets' names and Spares, as everywhere the songs are listed.
  const heads = liveHeads(shown, t);
  return (
    <div className="bg-card rounded-[16px] px-4 py-1 flex flex-col" data-testid="rehearsal-songs">
      <ol className="flex flex-col divide-y divide-border">
        {shown.map((song, i) => {
          const before = song.songId ? (earlier?.notes ?? []).filter((n) => n.songId === song.songId) : [];
          const own = song.songId
            ? notes.filter((n) => n.songId === song.songId && n.status === 'open').sort((a, b) => Number(isForMe(b, userId)) - Number(isForMe(a, userId)))
            : [];
          return (
            <React.Fragment key={song.id || i}>
            {heads[i] && (
              <li data-set-head="" className="pt-3 pb-1 bw-label-sm text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{heads[i]}</li>
            )}
            <li className="flex flex-col">
              <button
                type="button"
                onClick={() => {
                  haptic.tap();
                  onOpenSong(song);
                }}
                className={cn('w-full flex items-center gap-3 text-left cursor-pointer active:opacity-70', before.length + own.length > 0 ? 'min-h-11 pt-3 pb-1' : 'min-h-14 py-2')}
              >
                <SongWords title={song.title} artist={song.artist} songKey={song.key} own={song.ownKey}>
                  {song.setlistNotes && <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{song.setlistNotes}</span>}
                </SongWords>
                <ArrowUpRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
              {(before.length > 0 || own.length > 0) && (
                <div className="pb-2 flex flex-col">
                  {before.map((n) => earlier && <EarlierRow key={n.id} note={n} earlier={earlier} />)}
                  {own.map((n) => (
                    <p key={n.id} className="bw-body-md min-w-0 py-1 [overflow-wrap:anywhere]">
                      <NoteText text={noteHeadline(n, t, song.lyrics)} />
                      {n.body && n.preset && <span className="block bw-body-sm text-muted-foreground"><NoteText text={n.body} /></span>}
                    </p>
                  ))}
                </div>
              )}
            </li>
            </React.Fragment>
          );
        })}
      </ol>
      {(earlier?.notes ?? []).some((n) => n.status === 'open' && canMarkOk(n, earlier!.userId, earlier!.isAdmin)) && (
        <p className="py-3 border-t border-border bw-body-sm text-muted-foreground">{t('Done closes a note for the whole band.')}</p>
      )}
      {more > 0 && (
        <button type="button" onClick={onMore} className="self-start min-h-11 inline-flex items-center gap-1.5 bw-button-sm cursor-pointer">
          {more === 1 ? t('+ {count} more song', { count: 1 }) : t('+ {count} more songs', { count: more })}
          <ArrowUpRight className="w-4 h-4 text-muted-foreground" aria-hidden />
        </button>
      )}
    </div>
  );
};
