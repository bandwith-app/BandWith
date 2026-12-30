import React from 'react';
import { FitText } from '@/app/components/bw/FitText';
import { playerClock } from '@/lib/audioPlayer';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import type { SongName } from '@/lib/songPage/inSetlist';
import { DotLine, KeyTag } from './SetKey';
import { usePlaceInSet } from './SetlistParts';

export interface GlanceSong extends SongName {
  seconds?: number | null;
  /** It has a recording: with the song page closed the setlist goes from one of these to the next. */
  sounds?: boolean;
  /** One of the Spares (366). */
  spare?: boolean;
}

/** Seconds the setlist still plays from the song at `index`, less what of it has been played. */
export const secondsLeft = (songs: GlanceSong[], index: number, played = 0): number =>
  Math.max(0, songs.slice(index).reduce((n, s) => n + (s.sounds && !s.spare ? s.seconds || 0 : 0), 0) - Math.min(played, songs[index]?.seconds || 0));

/**
 * The Duo standing as a laptop: the setlist's page keeps its songs and buttons on the Deck, and
 * here, on the Display, what the band reads from a distance: the song playing (or the first one),
 * its key, what comes next and how long is left. It ends above the fold.
 */
export const SetGlance: React.FC<{ songs: GlanceSong[]; /** The song it is on; null: not started. */ index: number | null; playing: boolean }> = ({ songs, index, playing }) => {
  const t = useT();
  const place = usePlaceInSet();
  const [, again] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(again, 5000);
    return () => window.clearInterval(id);
  }, [playing]);
  const at = index ?? 0;
  const song = songs[at];
  if (!song) return null;
  const next = song.spare ? undefined : songs.slice(at + 1).find((s) => !s.spare && (index == null || s.sounds));
  const clock = index == null ? null : playerClock();
  const minutes = Math.round(secondsLeft(songs, at, clock?.trackId === song.id ? clock.position : 0) / 60);
  return (
    <div data-set-glance role="group" aria-label={song.title} className="flex-1 min-h-0 flex flex-col justify-center gap-3" style={{ marginBottom: 'calc(var(--bw-deck-top, 0px) - var(--bw-display-h, 0px) + 16px)' }}>
      <span className="bw-label-md normal-case text-muted-foreground">
        {index == null ? t('First song') : playing ? t('Now playing') : t('Paused')} · {song.spare ? t('Spares') : place(at + 1, songs.filter((s) => !s.spare).length)}
      </span>
      <FitText as="span" text={song.title} sizes={[64, 56, 48, 40, 32]} maxLines={2} wholeWords className="bw-display-xl !leading-[0.92]" />
      <DotLine
        className="bw-h3 normal-case leading-[1.3]"
        facts={[
          song.key && <KeyTag key="key" own={song.key} inSet={song.inSet} />,
          song.bpm && t('{bpm} BPM', { bpm: song.bpm }),
          index != null && minutes > 0 && t('{time} left', { time: durationLabel(minutes, t) }),
        ]}
      />
      {next && (
        <span className="bw-body-lg text-muted-foreground line-clamp-2">{t('Next: {title}', { title: next.title })}</span>
      )}
    </div>
  );
};

